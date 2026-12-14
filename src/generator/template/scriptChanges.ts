/**
 * Changes page (Behaviour Diff): what changed in the product's behaviour compared with
 * the baseline — scenarios added, removed, renamed, broken or fixed, behaviours reworded,
 * screenshots that look different — with before/after images and an approval flow.
 *
 * Note: this is emitted inside a template literal — no backticks or dollar-brace,
 * and backslashes must be doubled.
 */
export function getScriptChanges(): string {
  return `
  var behaviourDiff = (report.behaviourDiff && typeof report.behaviourDiff === 'object') ? report.behaviourDiff : null;
  var bdState = { kind: '', severity: '', query: '', highlight: true };

  var BD_KINDS = [
    { key: 'broken',     label: 'Broken',            icon: '&#128165;', sum: 'broken' },
    { key: 'removed',    label: 'Removed',           icon: '&#128465;&#65039;', sum: 'removed' },
    { key: 'skipped',    label: 'Now skipped',       icon: '&#9208;&#65039;', sum: 'skipped' },
    { key: 'added',      label: 'New',               icon: '&#127381;', sum: 'added' },
    { key: 'renamed',    label: 'Renamed',           icon: '&#9999;&#65039;', sum: 'renamed' },
    { key: 'behaviours', label: 'Behaviour edits',   icon: '&#128256;', sum: 'behaviourChanges' },
    { key: 'visual',     label: 'Looks different',   icon: '&#128444;&#65039;', sum: 'visualChanges' },
    { key: 'fixed',      label: 'Fixed',             icon: '&#9989;', sum: 'fixed' }
  ];
  var BD_KIND_LABEL = {
    added: 'New', removed: 'Removed', renamed: 'Renamed', broken: 'Broken', fixed: 'Fixed',
    skipped: 'Now skipped', unskipped: 'No longer skipped', behaviours: 'Behaviours changed',
    visual: 'Looks different', described: 'Description changed', tags: 'Tags changed', moved: 'Moved feature'
  };

  function bdHasKind(d, kind) {
    if (kind === 'broken' && d.change === 'added' && d.outcomeAfter === 'failed') return true;
    return (d.kinds || []).indexOf(kind) !== -1;
  }

  function bdMatches(d) {
    if (bdState.kind && !bdHasKind(d, bdState.kind)) return false;
    if (bdState.severity && d.severity !== bdState.severity) return false;
    if (bdState.query) {
      var q = bdState.query;
      var hay = [d.feature, d.scenario, d.previousScenario || '', d.file, (d.behaviourNames || []).join(' ')].join(' ').toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  }

  function bdWhen(iso) {
    if (!iso) return '';
    try { return new Date(iso).toLocaleString(); } catch (e) { return iso; }
  }

  function bdBaselineLabel() {
    var b = behaviourDiff.baseline || {};
    if (b.kind === 'previous') return 'the previous run';
    var label = '<code>' + escHtml(b.source || '') + '</code>';
    if (b.branch) label += ' &middot; ' + escHtml(b.branch) + (b.commit ? ' @ ' + escHtml(b.commit) : '');
    if (b.approvedBy) label += ' &middot; approved by ' + escHtml(b.approvedBy);
    return label;
  }

  function bdStatusPill() {
    var d = behaviourDiff;
    if (d.baseline.kind === 'none') return '<span class="bd-pill bd-pill-info">No baseline yet</span>';
    if (!d.scenarios.length) return '<span class="bd-pill bd-pill-ok">&#10003; No behaviour changes</span>';
    if (d.approved && d.approval) return '<span class="bd-pill bd-pill-ok">&#10003; Approved by ' + escHtml(d.approval.approvedBy) + '</span>';
    if (d.gateFailed) return '<span class="bd-pill bd-pill-fail">&#10005; Approval required</span>';
    return '<span class="bd-pill bd-pill-warn">&#9203; Awaiting review</span>';
  }

  // Heatmap of changed cells, drawn over the "after" screenshot.
  function bdDrawHeatmaps(root) {
    (root || document).querySelectorAll('canvas.bd-heat').forEach(function(canvas) {
      var grid = Number(canvas.getAttribute('data-grid')) || 32;
      var cells = (canvas.getAttribute('data-cells') || '').split(',').filter(Boolean).map(Number);
      canvas.width = grid; canvas.height = grid;
      var ctx = canvas.getContext && canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, grid, grid);
      ctx.fillStyle = 'rgba(244, 90, 90, 0.42)';
      cells.forEach(function(c) { ctx.fillRect(c % grid, Math.floor(c / grid), 1, 1); });
    });
  }

  function bdImage(src, label, items, index, heat) {
    var media = normalizeMediaPath(src);
    var enc = encodeURIComponent(JSON.stringify(items));
    var overlay = heat
      ? '<canvas class="bd-heat" data-grid="' + heat.grid + '" data-cells="' + heat.cells.join(',') + '" aria-hidden="true"></canvas>'
      : '';
    return '<figure class="bd-shot">' +
      '<figcaption>' + label + '</figcaption>' +
      '<div class="bd-shot-frame">' +
        '<img src="' + escHtml(media) + '" alt="' + escHtml(label) + ' screenshot" loading="lazy" ' +
          'data-gallery-items="' + enc + '" data-gallery-index="' + index + '" onclick="openScreenshotGalleryFromEl(this)">' +
        overlay +
      '</div>' +
    '</figure>';
  }

  function bdVisual(v) {
    var where = v.behaviour ? escHtml(v.behaviour) : 'Scenario screenshot';
    var pct = v.method === 'hash' ? 'image differs' : Math.max(1, Math.round(v.changedRatio * 100)) + '% of the screen changed';
    var size = '';
    if (v.sizeBefore && v.sizeAfter && (v.sizeBefore.width !== v.sizeAfter.width || v.sizeBefore.height !== v.sizeAfter.height)) {
      size = ' &middot; size ' + v.sizeBefore.width + '&times;' + v.sizeBefore.height + ' &rarr; ' + v.sizeAfter.width + '&times;' + v.sizeAfter.height;
    }
    var items = [];
    if (v.beforePath) items.push({ type: 'image', src: normalizeMediaPath(v.beforePath), label: 'Before' });
    if (v.afterPath) items.push({ type: 'image', src: normalizeMediaPath(v.afterPath), label: 'After' });
    var heat = v.method === 'fingerprint' && v.changedCells && v.changedCells.length ? { grid: v.grid || 32, cells: v.changedCells } : null;
    var shots = '';
    if (v.beforePath) shots += bdImage(v.beforePath, 'Before', items, 0, null);
    if (v.afterPath) shots += bdImage(v.afterPath, 'After', items, v.beforePath ? 1 : 0, heat);
    var note = v.beforePath ? '' : '<div class="bd-muted">The baseline image is not available here; the change was found from its stored fingerprint.</div>';
    return '<div class="bd-visual">' +
      '<div class="bd-visual-head"><span class="bd-visual-where">&#128444;&#65039; ' + where + '</span><span class="bd-muted">' + pct + size + '</span></div>' +
      '<div class="bd-shots">' + shots + '</div>' + note +
    '</div>';
  }

  function bdBehaviourList(d) {
    var names = d.behaviourNames || [];
    var changes = d.behaviourChanges || [];
    var byIndex = {};
    var removedAt = {};
    changes.forEach(function(c) {
      if (c.kind === 'removed' || c.kind === 'unreached') { (removedAt[c.index] = removedAt[c.index] || []).push(c); return; }
      (byIndex[c.index] = byIndex[c.index] || []).push(c);
    });
    if (d.change !== 'changed' || !changes.length) {
      if (!names.length) return '';
      var cls = d.change === 'removed' ? 'bd-beh bd-beh-removed' : d.change === 'added' ? 'bd-beh bd-beh-added' : 'bd-beh';
      return '<ol class="bd-behaviours">' + names.map(function(n) { return '<li class="' + cls + '">' + escHtml(n) + '</li>'; }).join('') + '</ol>';
    }
    var html = '';
    var removedLine = function(c) {
      if (c.kind === 'unreached') {
        return '<li class="bd-beh bd-beh-unreached"><span class="bd-beh-mark" title="Not reached">&#8856;</span>' + escHtml(c.name) +
          '<div class="bd-beh-was">not reached: the test stopped earlier</div></li>';
      }
      return '<li class="bd-beh bd-beh-removed"><span class="bd-beh-mark" title="Removed">&minus;</span><s>' + escHtml(c.name) + '</s></li>';
    };
    for (var i = 0; i < names.length; i++) {
      (removedAt[i] || []).forEach(function(c) { html += removedLine(c); });
      var cs = byIndex[i] || [];
      var kinds = cs.map(function(c) { return c.kind; });
      var reworded = cs.filter(function(c) { return c.kind === 'reworded'; })[0];
      var cls2 = 'bd-beh';
      var mark = '';
      if (kinds.indexOf('added') !== -1) { cls2 += ' bd-beh-added'; mark = '<span class="bd-beh-mark" title="New">+</span>'; }
      else if (reworded) { cls2 += ' bd-beh-reworded'; mark = '<span class="bd-beh-mark" title="Reworded">&#9998;</span>'; }
      if (kinds.indexOf('broken') !== -1) cls2 += ' bd-beh-broken';
      var extra = '';
      if (reworded) extra += '<div class="bd-beh-was">was <s>' + escHtml(reworded.previousName || '') + '</s></div>';
      if (kinds.indexOf('broken') !== -1) extra += '<div class="bd-beh-was bd-fail-text">now fails</div>';
      if (kinds.indexOf('fixed') !== -1) extra += '<div class="bd-beh-was bd-pass-text">passes again</div>';
      html += '<li class="' + cls2 + '">' + mark + escHtml(names[i]) + extra + '</li>';
    }
    Object.keys(removedAt).forEach(function(k) {
      if (Number(k) >= names.length) removedAt[k].forEach(function(c) { html += removedLine(c); });
    });
    return '<ol class="bd-behaviours">' + html + '</ol>';
  }

  function bdOutcome(o) {
    var cls = o === 'passed' ? 'bd-pass-text' : o === 'failed' ? 'bd-fail-text' : 'bd-muted';
    return '<span class="' + cls + '">' + escHtml(o || '') + '</span>';
  }

  function bdScenarioCard(d) {
    var badges = (d.kinds || []).map(function(k) {
      return '<span class="bd-kind bd-kind-' + k + '">' + escHtml(BD_KIND_LABEL[k] || k) + '</span>';
    });
    if (d.change === 'added' && d.outcomeAfter === 'failed') badges.push('<span class="bd-kind bd-kind-broken">Failing</span>');
    var outcome = '';
    if (d.outcomeBefore && d.outcomeAfter && d.outcomeBefore !== d.outcomeAfter) {
      outcome = '<div class="bd-outcome">' + bdOutcome(d.outcomeBefore) + ' &rarr; ' + bdOutcome(d.outcomeAfter) + '</div>';
    } else if (d.change === 'added' && d.outcomeAfter) {
      outcome = '<div class="bd-outcome">' + bdOutcome(d.outcomeAfter) + '</div>';
    }
    var title = escHtml(d.scenario);
    if (d.previousScenario) title += ' <span class="bd-was">was &ldquo;' + escHtml(d.previousScenario) + '&rdquo;</span>';
    var project = d.project ? '<span class="bd-project">' + escHtml(d.project) + '</span>' : '';
    var warn = d.change === 'removed' && d.outcomeBefore !== 'skipped'
      ? '<div class="bd-warn">&#9888;&#65039; No test covers this behaviour any more.</div>' : '';
    if (bdHasKind(d, 'skipped')) warn += '<div class="bd-warn">&#9888;&#65039; This scenario is skipped now, so its behaviour is not being checked.</div>';
    var moved = d.previousFeature ? '<div class="bd-muted">Moved from feature &ldquo;' + escHtml(d.previousFeature) + '&rdquo;</div>' : '';
    var desc = '';
    if (bdHasKind(d, 'described')) {
      desc = '<div class="bd-desc"><div><span class="bd-muted">Before</span> ' + escHtml(d.descriptionBefore || '(none)') + '</div>' +
        '<div><span class="bd-muted">After</span> ' + escHtml(d.descriptionAfter || '(none)') + '</div></div>';
    }
    var tags = '';
    if ((d.tagsAdded || []).length || (d.tagsRemoved || []).length) {
      tags = '<div class="bd-tags">' +
        (d.tagsAdded || []).map(function(t) { return '<span class="bd-tag bd-tag-add">+' + escHtml(t) + '</span>'; }).join('') +
        (d.tagsRemoved || []).map(function(t) { return '<span class="bd-tag bd-tag-del">&minus;' + escHtml(t) + '</span>'; }).join('') +
      '</div>';
    }
    var visuals = (d.visualChanges || []).map(bdVisual).join('');
    var link = d.testId && d.change !== 'removed'
      ? '<a class="bd-open" href="#/tests/' + encodeURIComponent(d.testId) + '" onclick="setTimeout(openFromLocationHash, 0)">Open test &rarr;</a>' : '';
    return '<article class="bd-card bd-sev-' + d.severity + '" data-key="' + escHtml(d.key) + '">' +
      '<header class="bd-card-head">' +
        '<span class="bd-sev-dot" title="' + escHtml(d.severity) + ' impact"></span>' +
        '<div class="bd-card-title"><div class="bd-scenario">' + title + project + '</div>' +
        '<div class="bd-file">' + escHtml(d.file) + '</div></div>' +
        '<div class="bd-badges">' + badges.join('') + '</div>' +
      '</header>' +
      outcome + warn + moved + desc + tags + bdBehaviourList(d) + visuals +
      (link ? '<div class="bd-card-foot">' + link + '</div>' : '') +
    '</article>';
  }

  function bdApprovalBlock() {
    var d = behaviourDiff;
    if (!d.scenarios.length || d.baseline.kind === 'none') return '';
    if (d.approved && d.approval) {
      return '<div class="bd-approval bd-approval-done">&#10003; Approved by <strong>' + escHtml(d.approval.approvedBy) + '</strong> on ' +
        escHtml(bdWhen(d.approval.approvedAt)) + (d.approval.note ? ': &ldquo;' + escHtml(d.approval.note) + '&rdquo;' : '') + '</div>';
    }
    var gate = d.gateFailed
      ? '<p class="bd-muted">This run fails until the changes are approved (failOn: ' + escHtml((d.failOn || []).join(', ')) + ').</p>' : '';
    return '<div class="bd-approval">' +
      '<div class="bd-approval-text"><strong>Expected changes?</strong> Approve this change set (<code>' + escHtml(d.diffHash) + '</code>) so reviewers and CI know they were intended.' + gate + '</div>' +
      '<form class="bd-approve-form" id="bdApproveForm" autocomplete="off">' +
        '<input id="bdApprover" type="text" placeholder="Your name" aria-label="Your name" required>' +
        '<input id="bdNote" type="text" placeholder="Note (optional)" aria-label="Approval note">' +
        '<button type="submit" class="bd-btn">Approve changes</button>' +
      '</form>' +
      '<div class="bd-approve-out" id="bdApproveOut" hidden></div>' +
    '</div>';
  }

  function bdCopyButton(label, text) {
    return '<button type="button" class="bd-btn bd-btn-ghost" data-bd-copy="' + encodeURIComponent(text) + '">' + label + '</button>';
  }

  function bdOnApprove(e) {
    e.preventDefault();
    var name = (document.getElementById('bdApprover').value || '').trim();
    if (!name) return;
    var note = (document.getElementById('bdNote').value || '').trim();
    var record = { diffHash: behaviourDiff.diffHash, approvedBy: name, approvedAt: new Date().toISOString() };
    if (note) record.note = note;
    // Keep the record short: only the counts that are not zero.
    var compact = {};
    ['added', 'removed', 'renamed', 'broken', 'fixed', 'skipped', 'behaviourChanges', 'visualChanges'].forEach(function(k) {
      if (behaviourDiff.summary[k]) compact[k] = behaviourDiff.summary[k];
    });
    record.summary = compact;
    var quote = function(s) { return '"' + s.replace(/"/g, '\\\\"') + '"'; };
    var cmd = 'npx playwright-spec-doc-reporter approve --by ' + quote(name) + ' --hash ' + behaviourDiff.diffHash + (note ? ' --note ' + quote(note) : '');
    var json = JSON.stringify(record, null, 2);
    var file = JSON.stringify({ schemaVersion: '1', approvals: [record] }, null, 2) + '\\n';
    var out = document.getElementById('bdApproveOut');
    var href = 'data:application/json;charset=utf-8,' + encodeURIComponent(file);
    out.innerHTML =
      '<p>Approval recorded for <strong>' + escHtml(name) + '</strong>. Save it in the repository so CI sees it:</p>' +
      '<ol>' +
        '<li>Run this in the project and commit <code>spec-doc-approvals.json</code>:<pre class="bd-pre">' + escHtml(cmd) + '</pre>' + bdCopyButton('Copy command', cmd) + '</li>' +
        '<li>Or add this entry to the <code>approvals</code> list in <code>spec-doc-approvals.json</code>:<pre class="bd-pre">' + escHtml(json) + '</pre>' +
          bdCopyButton('Copy entry', json) + ' <a class="bd-btn bd-btn-ghost" download="spec-doc-approvals.json" href="' + href + '">Download file</a></li>' +
        '<li>Or paste the command into the pull request so the author can run it.</li>' +
      '</ol>';
    out.hidden = false;
  }

  function bdRenderList() {
    var list = document.getElementById('bdList');
    if (!list) return;
    var shown = behaviourDiff.scenarios.filter(bdMatches);
    if (!shown.length) {
      list.innerHTML = '<div class="bd-empty-small">No changes match the filters.</div>';
      return;
    }
    var groups = [];
    var byFeature = {};
    shown.forEach(function(d) {
      if (!byFeature[d.feature]) { byFeature[d.feature] = []; groups.push(d.feature); }
      byFeature[d.feature].push(d);
    });
    list.innerHTML = groups.map(function(f) {
      var items = byFeature[f];
      return '<section class="bd-feature"><h3 class="bd-feature-title">' + escHtml(f) +
        ' <span class="bd-muted">' + items.length + ' changed scenario' + (items.length === 1 ? '' : 's') + '</span></h3>' +
        items.map(bdScenarioCard).join('') + '</section>';
    }).join('');
    list.classList.toggle('bd-no-heat', !bdState.highlight);
    bdDrawHeatmaps(list);
  }

  function bdEmpty(icon, title, body) {
    return '<div class="bd-empty"><div class="bd-empty-icon">' + icon + '</div><div class="bd-empty-title">' + title + '</div><div class="bd-muted">' + body + '</div></div>';
  }

  function renderChanges() {
    var navBtn = document.getElementById('navChanges');
    var section = document.getElementById('changes-section');
    if (!section) return;
    if (!behaviourDiff) {
      if (navBtn) navBtn.style.display = 'none';
      return;
    }
    if (navBtn) {
      navBtn.style.display = '';
      var n = behaviourDiff.scenarios.length;
      var badge = navBtn.querySelector('.nav-count');
      if (badge) {
        badge.textContent = n ? String(n) : '';
        badge.className = 'nav-count' + (behaviourDiff.summary.high ? ' nav-count-high' : '');
      }
    }
    var d = behaviourDiff;
    var head =
      '<div class="bd-head">' +
        '<div><div class="bd-title">Behaviour changes ' + bdStatusPill() + '</div>' +
        (d.baseline.kind === 'none' ? '' :
          '<div class="bd-muted">Compared with ' + bdBaselineLabel() + (d.baseline.generatedAt ? ' &middot; baseline from ' + escHtml(bdWhen(d.baseline.generatedAt)) : '') + '</div>') +
        '</div>' +
      '</div>';
    if (d.baseline.kind === 'none') {
      section.innerHTML = head + bdEmpty('&#128256;', 'No baseline to compare with yet',
        'This run&rsquo;s behaviour snapshot will be the baseline for the next run. To compare a pull request with your main branch, ' +
        'download main&rsquo;s report and set <code>behaviourDiff.baseline</code> to its folder, or save an approved baseline with ' +
        '<code>npx playwright-spec-doc-reporter baseline save</code>.');
      return;
    }
    if (!d.scenarios.length) {
      section.innerHTML = head + bdEmpty('&#9989;', 'No behaviour changes', d.summary.unchanged + ' scenario' + (d.summary.unchanged === 1 ? '' : 's') +
        ' behave exactly as in the baseline' + (d.summary.notRun ? ' (' + d.summary.notRun + ' not run this time)' : '') + '.');
      return;
    }
    var chips = BD_KINDS.filter(function(k) { return d.summary[k.sum] > 0; }).map(function(k) {
      return '<button type="button" class="bd-chip" data-bd-kind="' + k.key + '" aria-pressed="false">' + k.icon + ' ' + d.summary[k.sum] + ' ' + k.label + '</button>';
    }).join('');
    var sev = ['high', 'medium', 'low'].filter(function(s) { return d.summary[s] > 0; }).map(function(s) {
      return '<button type="button" class="bd-chip bd-chip-sev bd-sev-' + s + '" data-bd-sev="' + s + '" aria-pressed="false"><span class="bd-sev-dot"></span>' + d.summary[s] + ' ' + s + '</button>';
    }).join('');
    var stats = '<div class="bd-stats">' + d.summary.changedScenarios + ' of ' + d.summary.totalAfter + ' scenarios changed &middot; ' +
      d.summary.unchanged + ' unchanged' + (d.summary.notRun ? ' &middot; ' + d.summary.notRun + ' not run' : '') + '</div>';
    section.innerHTML = head + stats + bdApprovalBlock() +
      '<div class="bd-toolbar">' +
        '<div class="bd-chips" role="group" aria-label="Filter by kind of change">' + chips + '</div>' +
        '<div class="bd-chips" role="group" aria-label="Filter by impact">' + sev + '</div>' +
        '<input id="bdSearch" class="bd-search" type="search" placeholder="Search changes&#8230;" aria-label="Search changes">' +
        (d.summary.visualChanges ? '<label class="bd-toggle"><input type="checkbox" id="bdHeat" checked> Highlight changed areas</label>' : '') +
      '</div>' +
      '<div id="bdList"></div>';

    section.querySelectorAll('[data-bd-kind]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var k = btn.getAttribute('data-bd-kind');
        bdState.kind = bdState.kind === k ? '' : k;
        section.querySelectorAll('[data-bd-kind]').forEach(function(b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-bd-kind') === bdState.kind)); });
        bdRenderList();
      });
    });
    section.querySelectorAll('[data-bd-sev]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var s = btn.getAttribute('data-bd-sev');
        bdState.severity = bdState.severity === s ? '' : s;
        section.querySelectorAll('[data-bd-sev]').forEach(function(b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-bd-sev') === bdState.severity)); });
        bdRenderList();
      });
    });
    var search = document.getElementById('bdSearch');
    if (search) search.addEventListener('input', function() { bdState.query = search.value.trim().toLowerCase(); bdRenderList(); });
    var heat = document.getElementById('bdHeat');
    if (heat) heat.addEventListener('change', function() { bdState.highlight = heat.checked; bdRenderList(); });
    var form = document.getElementById('bdApproveForm');
    if (form) form.addEventListener('submit', bdOnApprove);
    section.addEventListener('click', function(e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-bd-copy]') : null;
      if (!btn) return;
      var text = decodeURIComponent(btn.getAttribute('data-bd-copy') || '');
      if (navigator.clipboard) {
        navigator.clipboard.writeText(text).then(function() {
          var old = btn.textContent;
          btn.textContent = 'Copied';
          setTimeout(function() { btn.textContent = old; }, 1500);
        });
      }
    });
    bdRenderList();
  }
`;
}
