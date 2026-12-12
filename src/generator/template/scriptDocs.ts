import { getDocExportStyles } from "./docExportStyles.js";

/**
 * Docs page ("Docs Studio"): a feature › scenario › step tree with search,
 * status and tag filters, and a live preview of the exported document.
 * Export set = checked scenarios that also match the current search and filters.
 *
 * Note: this is emitted inside a template literal — no backticks or dollar-brace,
 * and backslashes must be doubled.
 */
export function getScriptDocs(): string {
  return `
  var NL = '\\n';
  var DS_STATUSES = [
    { key: 'passed', label: 'Passed', icon: '\\u2713' },
    { key: 'failed', label: 'Failed', icon: '\\u2715' },
    { key: 'skipped', label: 'Skipped', icon: '\\u2013' },
    { key: 'flaky', label: 'Flaky', icon: '\\u26a1' }
  ];
  var ds = {
    features: [],
    checked: new Set(),
    open: new Set(),
    openSteps: new Set(),
    statuses: new Set(),
    tags: new Set(),
    tagMode: 'any',
    query: '',
    view: 'doc',
    opts: { title: '', status: true, steps: true, tags: true, durations: false, screenshots: true }
  };

  function dsStatus(t) {
    if (t.flaky || t.status === 'flaky') return 'flaky';
    if (t.status === 'passed' || t.status === 'skipped') return t.status;
    return 'failed';
  }

  // Steps as the guide shows them. Read from the raw test so each step keeps its screenshots;
  // same rule as buildBddHierarchy: with test.step() titles, only those.
  function dsSteps(sc) {
    if (sc.behaviours) {
      return sc.behaviours.map(function(b) { return { name: String(b), status: sc.status === 'passed' ? 'passed' : '', shots: [] }; });
    }
    var raw = (sc.test.steps || []).filter(function(s) { return s.title; });
    var named = raw.filter(function(s) { return s.category === 'test.step'; });
    return (named.length ? named : raw).map(function(s) {
      return { name: s.title, status: s.error ? 'failed' : (s.status || ''), shots: (s.screenshots || []).map(normalizeMediaPath).filter(Boolean) };
    });
  }

  // Test-level screenshots not already shown under a step.
  function dsExtraShots(t, steps) {
    var used = {};
    steps.forEach(function(s) { s.shots.forEach(function(u) { used[u] = 1; }); });
    return ((t.artifacts && t.artifacts.screenshots) || []).map(normalizeMediaPath)
      .filter(function(u) { if (!u || used[u]) return false; used[u] = 1; return true; });
  }

  function dsBuildModel() {
    ds.features = buildBddHierarchy(tests).map(function(f, fi) {
      return {
        id: 'f' + fi,
        name: f.name,
        description: f.description,
        file: f.file,
        scenarios: f.scenarios.map(function(sc, si) {
          var t = sc.test;
          var steps = dsSteps(sc);
          var shots = dsExtraShots(t, steps);
          return {
            id: 'f' + fi + 's' + si,
            name: sc.name,
            description: sc.description,
            status: dsStatus(t),
            tags: getTestTags(t),
            duration: t.durationMs || 0,
            steps: steps,
            shots: shots,
            shotCount: shots.length + steps.reduce(function(n, s) { return n + s.shots.length; }, 0)
          };
        })
      };
    });
    ds.features.forEach(function(f) { f.scenarios.forEach(function(sc) { ds.checked.add(sc.id); }); });
  }

  // --- filtering ---------------------------------------------------------
  function dsPassesFilters(sc) {
    if (ds.statuses.size && !ds.statuses.has(sc.status)) return false;
    if (ds.tags.size) {
      var has = function(tg) { return sc.tags.indexOf(tg) !== -1; };
      var wanted = Array.from(ds.tags);
      if (ds.tagMode === 'all' ? !wanted.every(has) : !wanted.some(has)) return false;
    }
    return true;
  }
  function dsHit(text) { return String(text || '').toLowerCase().indexOf(ds.query) !== -1; }
  function dsScenarioHits(sc) {
    return dsHit(sc.name) || dsHit(sc.description) ||
      sc.tags.some(dsHit) || sc.steps.some(function(s) { return dsHit(s.name); });
  }
  // Features with only the scenarios that match search + filters.
  function dsVisible() {
    return ds.features.map(function(f) {
      var featHit = ds.query && (dsHit(f.name) || dsHit(f.description) || dsHit(f.file));
      var scs = f.scenarios.filter(function(sc) {
        return dsPassesFilters(sc) && (!ds.query || featHit || dsScenarioHits(sc));
      });
      return { f: f, scenarios: scs };
    }).filter(function(v) { return v.scenarios.length > 0; });
  }
  function dsExportFeatures() {
    return dsVisible().map(function(v) {
      return Object.assign({}, v.f, { scenarios: v.scenarios.filter(function(sc) { return ds.checked.has(sc.id); }) });
    }).filter(function(f) { return f.scenarios.length > 0; });
  }

  // Highlight the search term (no regex: the term is user text).
  function dsHl(text) {
    var s = String(text || '');
    if (!ds.query) return escHtml(s);
    var lower = s.toLowerCase(), out = '', i = 0, at;
    while ((at = lower.indexOf(ds.query, i)) !== -1) {
      out += escHtml(s.slice(i, at)) + '<mark>' + escHtml(s.slice(at, at + ds.query.length)) + '</mark>';
      i = at + ds.query.length;
    }
    return out + escHtml(s.slice(i));
  }

  // --- tree ----------------------------------------------------------------
  function dsStatusIcon(st) {
    var d = DS_STATUSES.filter(function(x) { return x.key === st; })[0];
    return '<span class="ds-st ds-st-' + st + '" title="' + (d ? d.label : st) + '">' + (d ? d.icon : '') + '</span>';
  }

  function renderDocTree() {
    var visible = dsVisible();
    var tree = document.getElementById('dsTree');
    var active = document.activeElement && document.activeElement.closest && document.activeElement.closest('[data-ds-row]');
    var activeKey = active ? active.getAttribute('data-ds-row') : null;

    if (!visible.length) {
      tree.innerHTML = '<div class="ds-empty"><div class="ds-empty-icon">\\u2315</div><div>No scenarios match.</div>' +
        '<button class="ds-link" data-ds-action="clear">Clear search and filters</button></div>';
    } else {
      tree.innerHTML = visible.map(function(v) {
        var f = v.f;
        var on = v.scenarios.filter(function(sc) { return ds.checked.has(sc.id); }).length;
        var open = ds.open.has(f.id) || !!ds.query;
        var bar = v.scenarios.map(function(sc) { return '<i class="ds-seg ds-seg-' + sc.status + '"></i>'; }).join('');
        var rows = v.scenarios.map(function(sc) {
          var stepsOpen = ds.openSteps.has(sc.id) || (ds.query && sc.steps.some(function(s) { return dsHit(s.name); }));
          var tags = sc.tags.map(function(tg) { return '<span class="ds-tag">' + dsHl(tg) + '</span>'; }).join('');
          var steps = stepsOpen && sc.steps.length
            ? '<ol class="ds-steps">' + sc.steps.map(function(s) { return '<li class="ds-step-' + (s.status || 'none') + '">' + dsHl(s.name) + '</li>'; }).join('') + '</ol>'
            : '';
          return '<div role="treeitem" aria-level="2" aria-selected="' + ds.checked.has(sc.id) + '"' + (sc.steps.length ? ' aria-expanded="' + !!stepsOpen + '"' : '') + '>' +
            '<div class="ds-row ds-row-sc" data-ds-row="' + sc.id + '" tabindex="-1">' +
              (sc.steps.length ? '<button class="ds-caret' + (stepsOpen ? ' open' : '') + '" data-ds-steps="' + sc.id + '" tabindex="-1" aria-label="Show steps">\\u25b8</button>' : '<span class="ds-caret-sp"></span>') +
              '<input type="checkbox" class="ds-cb" data-ds-sc="' + sc.id + '"' + (ds.checked.has(sc.id) ? ' checked' : '') + ' tabindex="-1" aria-label="Include scenario">' +
              dsStatusIcon(sc.status) +
              '<span class="ds-sc-main"><span class="ds-name ds-sc-name">' + dsHl(sc.name) + '</span>' +
              (tags || sc.shotCount ? '<span class="ds-sc-meta">' + tags +
                (sc.shotCount ? '<span class="ds-shots" title="' + sc.shotCount + ' screenshot' + (sc.shotCount === 1 ? '' : 's') + '">\ud83d\udcf7 ' + sc.shotCount + '</span>' : '') +
              '</span>' : '') + '</span>' +
            '</div>' + steps +
          '</div>';
        }).join('');
        return '<div class="ds-feat" role="treeitem" aria-level="1" aria-expanded="' + open + '">' +
          '<div class="ds-row ds-row-feat" data-ds-row="' + f.id + '" tabindex="-1">' +
            '<button class="ds-caret' + (open ? ' open' : '') + '" data-ds-open="' + f.id + '" tabindex="-1" aria-label="Expand feature">\\u25b8</button>' +
            '<input type="checkbox" class="ds-cb" data-ds-feat="' + f.id + '"' + (on === v.scenarios.length ? ' checked' : '') + (on > 0 && on < v.scenarios.length ? ' data-ds-mixed="1"' : '') + ' tabindex="-1" aria-label="Include feature">' +
            '<span class="ds-feat-main"><span class="ds-name ds-feat-name">' + dsHl(f.name) + '</span>' +
            (f.file ? '<span class="ds-file">' + dsHl(f.file) + '</span>' : '') + '</span>' +
            '<span class="ds-bar" aria-hidden="true">' + bar + '</span>' +
            '<span class="ds-count">' + on + '/' + v.scenarios.length + '</span>' +
          '</div>' +
          (open ? '<div role="group">' + rows + '</div>' : '') +
        '</div>';
      }).join('');
      tree.querySelectorAll('[data-ds-mixed]').forEach(function(cb) { cb.indeterminate = true; });
    }

    var rows = tree.querySelectorAll('[data-ds-row]');
    var target = (activeKey && tree.querySelector('[data-ds-row="' + activeKey + '"]')) || rows[0];
    if (target) target.setAttribute('tabindex', '0');
    if (activeKey && target) target.focus();

    var allIds = [];
    visible.forEach(function(v) { v.scenarios.forEach(function(sc) { allIds.push(sc.id); }); });
    var allOn = allIds.filter(function(id) { return ds.checked.has(id); }).length;
    var all = document.getElementById('dsAll');
    all.checked = allIds.length > 0 && allOn === allIds.length;
    all.indeterminate = allOn > 0 && allOn < allIds.length;
    document.getElementById('dsTreeMeta').textContent = visible.length + ' feature' + (visible.length === 1 ? '' : 's') + ' \\u00b7 ' + allIds.length + ' scenario' + (allIds.length === 1 ? '' : 's');
  }

  // --- filters bar ---------------------------------------------------------
  function renderDocFilters() {
    var counts = {};
    ds.features.forEach(function(f) { f.scenarios.forEach(function(sc) { counts[sc.status] = (counts[sc.status] || 0) + 1; }); });
    document.getElementById('dsStatus').innerHTML = DS_STATUSES.filter(function(s) { return counts[s.key]; }).map(function(s) {
      return '<button class="ds-chip ds-chip-' + s.key + '" data-ds-status="' + s.key + '" aria-pressed="' + ds.statuses.has(s.key) + '">' +
        '<span class="ds-chip-dot"></span>' + s.label + '<span class="ds-chip-n">' + counts[s.key] + '</span></button>';
    }).join('');

    var tagCounts = {};
    ds.features.forEach(function(f) { f.scenarios.forEach(function(sc) { sc.tags.forEach(function(tg) { tagCounts[tg] = (tagCounts[tg] || 0) + 1; }); }); });
    var tagNames = Object.keys(tagCounts).sort();
    var pop = document.getElementById('dsTagsPop');
    pop.hidden = tagNames.length === 0;
    document.getElementById('dsTagsLabel').textContent = ds.tags.size ? 'Tags \\u00b7 ' + ds.tags.size : 'Tags';
    pop.classList.toggle('ds-on', ds.tags.size > 0);
    document.getElementById('dsTagList').innerHTML = tagNames.map(function(tg) {
      return '<label class="ds-tag-opt"><input type="checkbox" data-ds-tag="' + escHtml(tg) + '"' + (ds.tags.has(tg) ? ' checked' : '') + '>' +
        '<span class="ds-tag">' + escHtml(tg) + '</span><span class="ds-chip-n">' + tagCounts[tg] + '</span></label>';
    }).join('');
    document.querySelectorAll('[data-ds-tagmode]').forEach(function(b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-ds-tagmode') === ds.tagMode)); });
  }

  // --- documents -------------------------------------------------------------
  function dsTitle() { return ds.opts.title || report.title || 'Test Suite'; }
  function dsFmtMs(ms) { return ms >= 1000 ? (ms / 1000).toFixed(1) + 's' : Math.round(ms) + 'ms'; }
  function dsSlug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'spec'; }

  function generateDocumentation(features, opts) {
    opts = opts || ds.opts;
    var mark = { passed: '\\u2705', failed: '\\u274c', skipped: '\\u23ed\\ufe0f', flaky: '\\u26a0\\ufe0f' };
    var lines = ['# ' + dsTitle(), '', '> Behaviour specification \\u00b7 generated ' + new Date(report.generatedAt || Date.now()).toLocaleString(), ''];
    features.forEach(function(f) {
      lines.push('## ' + f.name, '');
      if (f.description) lines.push(f.description, '');
      f.scenarios.forEach(function(sc) {
        lines.push('### ' + (opts.status ? mark[sc.status] + ' ' : '') + sc.name, '');
        var meta = [];
        if (opts.tags && sc.tags.length) meta.push(sc.tags.map(function(t) { return '\`' + t + '\`'; }).join(' '));
        if (opts.durations) meta.push(dsFmtMs(sc.duration));
        if (meta.length) lines.push(meta.join(' \\u00b7 '), '');
        if (sc.description) lines.push('_' + sc.description + '_', '');
        if (opts.steps && sc.steps.length) {
          sc.steps.forEach(function(s, i) {
            lines.push((i + 1) + '. ' + s.name);
            if (opts.screenshots) s.shots.forEach(function(u) { lines.push('', '   ![' + s.name + '](' + u + ')', ''); });
          });
          lines.push('');
        }
        if (opts.screenshots) (opts.steps ? sc.shots : dsAllShots(sc)).forEach(function(u) { lines.push('![' + sc.name + '](' + u + ')', ''); });
      });
    });
    return lines.join(NL);
  }

  function dsAllShots(sc) {
    var out = [];
    sc.steps.forEach(function(s) { out = out.concat(s.shots); });
    return out.concat(sc.shots);
  }

  // srcMap: optional { path: dataUrl } from dsEmbedShots, so a download is self-contained.
  function generateHtmlDocumentation(features, opts, srcMap) {
    opts = opts || ds.opts;
    var img = function(u, alt) {
      return '<figure class="shot"><img loading="lazy" src="' + escHtml((srcMap && srcMap[u]) || u) + '" alt="' + escHtml(alt) + '"></figure>';
    };
    var title = dsTitle();
    var all = [];
    features.forEach(function(f) { f.scenarios.forEach(function(sc) { all.push(sc); }); });
    var passed = all.filter(function(sc) { return sc.status === 'passed' || sc.status === 'flaky'; }).length;
    var pct = all.length ? Math.round(passed * 100 / all.length) : 0;
    var steps = all.reduce(function(n, sc) { return n + sc.steps.length; }, 0);
    var label = { passed: 'Passed', failed: 'Failed', skipped: 'Skipped', flaky: 'Flaky' };
    var env = report.environment || {};
    var envChips = ['playwrightVersion', 'os', 'nodeVersion'].filter(function(k) { return env[k]; })
      .map(function(k) { return '<span class="chip">' + escHtml((k === 'playwrightVersion' ? 'Playwright ' : '') + env[k]) + '</span>'; }).join('');
    var date = new Date(report.generatedAt || Date.now());
    var dateText = date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

    var ring = '<svg class="ring" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.5" class="ring-bg"/>' +
      (pct > 0 ? '<circle cx="18" cy="18" r="15.5" class="ring-fg" stroke-dasharray="' + (pct * 0.974).toFixed(1) + ' 100"/>' : '') + '</svg>';

    var toc = features.map(function(f, fi) {
      return '<li><a href="#f' + (fi + 1) + '" class="toc-f">' + escHtml(f.name) + '</a><ol>' +
        f.scenarios.map(function(sc, si) {
          return '<li data-sc="s' + (fi + 1) + '-' + (si + 1) + '"><a href="#s' + (fi + 1) + '-' + (si + 1) + '">' +
            (opts.status ? '<i class="dot ' + sc.status + '"></i>' : '') + escHtml(sc.name) + '</a></li>';
        }).join('') + '</ol></li>';
    }).join('');

    var body = features.map(function(f, fi) {
      var n = fi + 1;
      return '<section class="feature" id="f' + n + '">' +
        '<div class="feature-head"><div class="kicker">Feature ' + (n < 10 ? '0' + n : n) + '</div>' +
        '<h2>' + escHtml(f.name) + '</h2>' +
        (f.description ? '<p class="lede">' + escHtml(f.description) + '</p>' : '') +
        '<div class="feature-meta">' + (f.file ? '<code>' + escHtml(f.file) + '</code>' : '') +
        '<span>' + f.scenarios.length + ' scenario' + (f.scenarios.length === 1 ? '' : 's') + '</span></div></div>' +
        f.scenarios.map(function(sc, si) {
          var id = 's' + n + '-' + (si + 1);
          var search = [sc.name, sc.description || '', sc.tags.join(' ')].concat(sc.steps.map(function(s) { return s.name; })).join(' ').toLowerCase();
          return '<article class="scenario" id="' + id + '" data-search="' + escHtml(search) + '">' +
            '<header><h3><a class="anchor" href="#' + id + '" aria-label="Link to scenario">#</a>' + escHtml(sc.name) + '</h3>' +
            (opts.status ? '<span class="pill ' + sc.status + '">' + label[sc.status] + '</span>' : '') + '</header>' +
            (sc.description ? '<p class="desc">' + escHtml(sc.description) + '</p>' : '') +
            ((opts.tags && sc.tags.length) || opts.durations ? '<div class="meta">' +
              (opts.tags ? sc.tags.map(function(t) { return '<span class="tag">' + escHtml(t) + '</span>'; }).join('') : '') +
              (opts.durations ? '<span class="dur">' + dsFmtMs(sc.duration) + '</span>' : '') + '</div>' : '') +
            (opts.steps && sc.steps.length ? '<ol class="steps">' + sc.steps.map(function(s) {
              var st = opts.status ? (s.status === 'failed' ? 'bad' : s.status === 'passed' ? 'ok' : 'na') : 'na';
              return '<li class="' + st + '"><span>' + escHtml(s.name) + '</span>' +
                (opts.screenshots ? s.shots.map(function(u) { return img(u, s.name); }).join('') : '') + '</li>';
            }).join('') + '</ol>' : '') +
            (opts.screenshots ? (function() {
              var rest = opts.steps ? sc.shots : dsAllShots(sc);
              return rest.length ? '<div class="shots">' + rest.map(function(u) { return img(u, sc.name); }).join('') + '</div>' : '';
            })() : '') +
          '</article>';
        }).join('') +
      '</section>';
    }).join('');

    var script = "var q=document.getElementById('q');q&&q.addEventListener('input',function(){var v=q.value.trim().toLowerCase();" +
      "document.querySelectorAll('.scenario').forEach(function(a){var on=!v||a.dataset.search.indexOf(v)!==-1;a.hidden=!on;var li=document.querySelector('[data-sc=\\"'+a.id+'\\"]');if(li)li.hidden=!on;});" +
      "document.querySelectorAll('.feature').forEach(function(s){s.hidden=!s.querySelector('.scenario:not([hidden])');});" +
      "document.getElementById('none').hidden=!!document.querySelector('.scenario:not([hidden])');});" +
      "var links={};document.querySelectorAll('.toc a').forEach(function(a){links[a.getAttribute('href').slice(1)]=a;});" +
      "if('IntersectionObserver' in window){var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){" +
      "document.querySelectorAll('.toc a.on').forEach(function(a){a.classList.remove('on');});var a=links[e.target.id];if(a){a.classList.add('on');if(a.scrollIntoView&&a.closest('.toc').scrollHeight>a.closest('.toc').clientHeight)a.scrollIntoView({block:'nearest'});}}});}," +
      "{rootMargin:'-10% 0px -80% 0px'});document.querySelectorAll('.scenario,.feature').forEach(function(el){io.observe(el);});}";

    return '<!DOCTYPE html>' + NL + '<html lang="en"><head><meta charset="UTF-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>' + escHtml(title) + '</title><style>' + DS_EXPORT_CSS + '</style></head><body>' +
      '<header class="cover"><div class="cover-in">' +
        '<div class="eyebrow">Behaviour specification</div>' +
        '<h1>' + escHtml(title) + '</h1>' +
        '<p class="sub">' + escHtml(dateText) + envChips + '</p>' +
        '<div class="stats">' +
          '<div class="stat"><b>' + features.length + '</b><span>Features</span></div>' +
          '<div class="stat"><b>' + all.length + '</b><span>Scenarios</span></div>' +
          (opts.steps ? '<div class="stat"><b>' + steps + '</b><span>Steps</span></div>' : '') +
          (opts.status ? '<div class="stat stat-ring">' + ring + '<div><b>' + pct + '%</b><span>Passing</span></div></div>' : '') +
        '</div></div></header>' +
      '<div class="layout"><nav class="toc" aria-label="Contents">' +
        '<input id="q" type="search" placeholder="Filter scenarios\\u2026" aria-label="Filter scenarios">' +
        '<ol>' + toc + '</ol></nav>' +
      '<main>' + (body || '<p class="empty">No scenarios selected.</p>') +
        '<p id="none" class="empty" hidden>No scenarios match.</p>' +
        '<footer class="foot">Generated with playwright-spec-doc-reporter</footer></main></div>' +
      '<script>' + script + '<\\/script></body></html>';
  }

  // --- preview + export -------------------------------------------------------
  var dsPreviewTimer = null;
  function refreshDocContent() {
    clearTimeout(dsPreviewTimer);
    var features = dsExportFeatures();
    var n = features.reduce(function(a, f) { return a + f.scenarios.length; }, 0);
    document.getElementById('dsExportCount').innerHTML = '<b>' + n + '</b> scenario' + (n === 1 ? '' : 's') + ' in <b>' + features.length + '</b> feature' + (features.length === 1 ? '' : 's');
    document.querySelectorAll('[data-ds-dl]').forEach(function(b) { b.disabled = n === 0; });
    dsPreviewTimer = setTimeout(function() {
      if (ds.view === 'md') document.getElementById('dsMarkdown').textContent = generateDocumentation(features);
      else document.getElementById('dsPreview').srcdoc = generateHtmlDocumentation(features);
    }, 120);
  }

  function dsRefresh() { renderDocFilters(); renderDocTree(); refreshDocContent(); }

  function dsDownload(name, content, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: type }));
    a.download = name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function() { URL.revokeObjectURL(a.href); }, 1000);
  }

  function dsSetChecked(ids, on) { ids.forEach(function(id) { if (on) ds.checked.add(id); else ds.checked.delete(id); }); }
  function dsFeatureScenarioIds(fid) {
    var v = dsVisible().filter(function(x) { return x.f.id === fid; })[0];
    return v ? v.scenarios.map(function(sc) { return sc.id; }) : [];
  }

  // Inline the screenshots the export uses as data URLs. Browsers refuse to read files from a
  // report opened via file://; those fall back to absolute links (work on this machine only).
  function dsEmbedShots(features) {
    if (!ds.opts.screenshots) return Promise.resolve({});
    var urls = {};
    features.forEach(function(f) { f.scenarios.forEach(function(sc) { dsAllShots(sc).forEach(function(u) { urls[u] = 1; }); }); });
    var map = {};
    return Promise.all(Object.keys(urls).map(function(u) {
      return fetch(u).then(function(r) { if (!r.ok) throw new Error(r.status); return r.blob(); })
        .then(function(b) { return new Promise(function(res, rej) { var fr = new FileReader(); fr.onload = function() { res(fr.result); }; fr.onerror = rej; fr.readAsDataURL(b); }); })
        .then(function(d) { map[u] = d; })
        .catch(function() { map[u] = new URL(u, location.href).href; });
    })).then(function() { return map; });
  }

  function bindDocPage() {
    dsBuildModel();
    ds.opts.title = report.title || '';
    document.getElementById('dsOptTitle').value = ds.opts.title;
    var tree = document.getElementById('dsTree');

    var searchTimer = null;
    var search = document.getElementById('dsSearch');
    search.addEventListener('input', function() {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function() { ds.query = search.value.trim().toLowerCase(); renderDocTree(); refreshDocContent(); }, 120);
    });
    document.addEventListener('keydown', function(e) {
      var panel = document.getElementById('page-docs');
      if (e.key === '/' && panel.classList.contains('active') && !/INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '')) {
        e.preventDefault(); search.focus();
      }
    });

    document.getElementById('page-docs').addEventListener('click', function(e) {
      var el = e.target.closest('[data-ds-status],[data-ds-tagmode],[data-ds-open],[data-ds-steps],[data-ds-action],[data-ds-view],[data-ds-dl]');
      if (!el) return;
      if (el.hasAttribute('data-ds-status')) {
        var s = el.getAttribute('data-ds-status');
        if (ds.statuses.has(s)) ds.statuses.delete(s); else ds.statuses.add(s);
        return dsRefresh();
      }
      if (el.hasAttribute('data-ds-tagmode')) { ds.tagMode = el.getAttribute('data-ds-tagmode'); return dsRefresh(); }
      if (el.hasAttribute('data-ds-open')) {
        var fid = el.getAttribute('data-ds-open');
        if (ds.open.has(fid)) ds.open.delete(fid); else ds.open.add(fid);
        return renderDocTree();
      }
      if (el.hasAttribute('data-ds-steps')) {
        var sid = el.getAttribute('data-ds-steps');
        if (ds.openSteps.has(sid)) ds.openSteps.delete(sid); else ds.openSteps.add(sid);
        return renderDocTree();
      }
      if (el.hasAttribute('data-ds-view')) {
        ds.view = el.getAttribute('data-ds-view');
        document.querySelectorAll('[data-ds-view]').forEach(function(b) { b.setAttribute('aria-pressed', String(b === el)); });
        document.getElementById('dsPreview').hidden = ds.view !== 'doc';
        document.getElementById('dsMarkdown').hidden = ds.view !== 'md';
        return refreshDocContent();
      }
      if (el.hasAttribute('data-ds-dl')) {
        var kind = el.getAttribute('data-ds-dl'), feats = dsExportFeatures(), slug = dsSlug(dsTitle());
        el.closest('details') && el.closest('details').removeAttribute('open');
        if (kind === 'md') return dsDownload(slug + '.md', generateDocumentation(feats), 'text/markdown');
        var win = kind === 'pdf' ? window.open('', '_blank') : null; // open now, before any await, or it is blocked
        var label = el.innerHTML;
        el.disabled = true;
        dsEmbedShots(feats).then(function(map) {
          var html = generateHtmlDocumentation(feats, ds.opts, map);
          if (kind === 'html') dsDownload(slug + '.html', html, 'text/html');
          if (win) { win.document.write(html); win.document.close(); win.focus(); setTimeout(function() { win.print(); }, 400); }
        }).finally(function() { el.disabled = false; el.innerHTML = label; });
        if (ds.opts.screenshots) el.textContent = 'Embedding screenshots\u2026';
        return;
      }
      var action = el.getAttribute('data-ds-action');
      if (action === 'expand') ds.features.forEach(function(f) { ds.open.add(f.id); });
      if (action === 'collapse') { ds.open.clear(); ds.openSteps.clear(); }
      if (action === 'clear') {
        ds.query = ''; search.value = ''; ds.statuses.clear(); ds.tags.clear();
        return dsRefresh();
      }
      renderDocTree();
    });

    document.getElementById('page-docs').addEventListener('change', function(e) {
      var el = e.target;
      if (el.id === 'dsAll') {
        var ids = [];
        dsVisible().forEach(function(v) { v.scenarios.forEach(function(sc) { ids.push(sc.id); }); });
        dsSetChecked(ids, el.checked);
      } else if (el.hasAttribute('data-ds-feat')) {
        dsSetChecked(dsFeatureScenarioIds(el.getAttribute('data-ds-feat')), el.checked);
      } else if (el.hasAttribute('data-ds-sc')) {
        dsSetChecked([el.getAttribute('data-ds-sc')], el.checked);
      } else if (el.hasAttribute('data-ds-tag')) {
        var tg = el.getAttribute('data-ds-tag');
        if (el.checked) ds.tags.add(tg); else ds.tags.delete(tg);
        return dsRefresh();
      } else if (el.hasAttribute('data-ds-opt')) {
        ds.opts[el.getAttribute('data-ds-opt')] = el.checked;
        return refreshDocContent();
      } else return;
      renderDocTree(); refreshDocContent();
    });
    document.getElementById('dsOptTitle').addEventListener('input', function(e) { ds.opts.title = e.target.value; refreshDocContent(); });

    // Tree keyboard: arrows move / expand / collapse, Space toggles the checkbox.
    tree.addEventListener('keydown', function(e) {
      var row = e.target.closest('[data-ds-row]');
      if (!row) return;
      var rows = Array.from(tree.querySelectorAll('[data-ds-row]'));
      var i = rows.indexOf(row), key = row.getAttribute('data-ds-row'), isFeat = key.indexOf('s') === -1;
      var move = function(r) { if (!r) return; rows.forEach(function(x) { x.setAttribute('tabindex', '-1'); }); r.setAttribute('tabindex', '0'); r.focus(); };
      var caret = row.querySelector('.ds-caret');
      var expanded = caret && caret.classList.contains('open');
      if (e.key === 'ArrowDown') move(rows[i + 1]);
      else if (e.key === 'ArrowUp') move(rows[i - 1]);
      else if (e.key === 'Home') move(rows[0]);
      else if (e.key === 'End') move(rows[rows.length - 1]);
      else if (e.key === 'ArrowRight' && caret && !expanded) caret.click();
      else if (e.key === 'ArrowLeft' && caret && expanded) caret.click();
      else if (e.key === 'ArrowLeft' && !isFeat) move(tree.querySelector('[data-ds-row="' + key.split('s')[0] + '"]'));
      else if (e.key === ' ' || e.key === 'Enter') { var cb = row.querySelector('.ds-cb'); cb.checked = !cb.checked; cb.dispatchEvent(new Event('change', { bubbles: true })); }
      else return;
      e.preventDefault();
    });
    tree.addEventListener('click', function(e) {
      var row = e.target.closest('[data-ds-row]');
      // Clicking a row expands it; including/excluding stays on the checkbox (or Space).
      if (row && !e.target.closest('input,button')) {
        var caret = row.querySelector('.ds-caret');
        if (caret) caret.click();
      }
    });

    // Close popovers on outside click / Escape.
    document.addEventListener('click', function(e) {
      document.querySelectorAll('#page-docs details[open]').forEach(function(d) { if (!d.contains(e.target)) d.removeAttribute('open'); });
    });
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape') document.querySelectorAll('#page-docs details[open]').forEach(function(d) { d.removeAttribute('open'); });
    });

    dsRefresh();
  }

  var DS_EXPORT_CSS = ${JSON.stringify(getDocExportStyles())};
`;
}
