export function getScriptInteractions(): string {
  return `
  function applyFilters() {
    document.querySelectorAll('.filter-btn[data-filter]').forEach(function(b) { b.setAttribute('aria-pressed', b.classList.contains('active') ? 'true' : 'false'); });
    const query = (document.getElementById('search-input').value || '').toLowerCase().trim();
    const activeStatuses = window.__activeStatuses || new Set(['all']);
    const activeType = window.__typeFilter || 'all';
    const activeTags = window.__activeTags || new Set();
    var matchCount = 0;
    var totalCount = 0;
    document.querySelectorAll('#suitesContainer .test-detail-block').forEach(function(row) {
      totalCount++;
      const st = row.getAttribute('data-status');
      const matchStatus = activeStatuses.has('all') || activeStatuses.has(st) || (activeStatuses.has('flaky') && row.getAttribute('data-flaky') === 'true');
      const rowType = row.getAttribute('data-type') || 'other';
      const matchType = activeType === 'all' || rowType === activeType;
      const rowTags = (row.getAttribute('data-tags') || '').split(',').filter(Boolean);
      var matchTag = activeTags.size === 0;
      if (!matchTag) {
        activeTags.forEach(function(tag) {
          if (rowTags.indexOf(tag) >= 0) matchTag = true;
        });
      }
      const matchQuery = !query || (row.textContent || '').toLowerCase().includes(query);
      var show = matchStatus && matchType && matchTag && matchQuery;
      row.style.display = show ? '' : 'none';
      if (show) matchCount++;
    });
    var hasActiveFilter = !activeStatuses.has('all') || activeType !== 'all' || activeTags.size > 0 || query;
    document.querySelectorAll('#suitesContainer .suite-block').forEach(function(suite) {
      var hasVisible = suite.querySelectorAll('.test-detail-block:not([style*="display: none"])').length > 0;
      suite.style.display = hasVisible ? '' : 'none';
      if (hasVisible && hasActiveFilter) {
        // Auto-open collapsed suites so filtered tests are actually visible
        var body = suite.querySelector('.suite-body');
        var toggle = suite.querySelector('.suite-toggle');
        if (body) body.classList.add('open');
        if (toggle) toggle.classList.add('open');
      }
    });
    highlightSearchMatches(query);
    var countEl = document.getElementById('search-result-count');
    if (countEl) countEl.textContent = hasActiveFilter ? matchCount + ' of ' + totalCount + ' test' + (totalCount !== 1 ? 's' : '') : '';
  }

  function highlightSearchMatches(query) {
    document.querySelectorAll('.search-highlight').forEach(function(el) {
      var parent = el.parentNode;
      parent.replaceChild(document.createTextNode(el.textContent), el);
      parent.normalize();
    });
    if (!query) return;
    document.querySelectorAll('#suitesContainer .test-detail-block:not([style*="display: none"]) .suite-name').forEach(function(nameEl) {
      var text = nameEl.textContent || '';
      var lower = text.toLowerCase();
      var idx = lower.indexOf(query);
      if (idx === -1) return;
      nameEl.innerHTML = escHtml(text.slice(0, idx)) + '<span class="search-highlight">' + escHtml(text.slice(idx, idx + query.length)) + '</span>' + escHtml(text.slice(idx + query.length));
    });
  }

  var _searchDebounce = null;
  function bindFilters() {
    window.__activeStatuses = new Set(['all']);
    window.__typeFilter = 'all';
    window.__activeTags = new Set();

    // Search input
    document.getElementById('search-input').addEventListener('input', function() {
      clearTimeout(_searchDebounce);
      _searchDebounce = setTimeout(applyFilters, 180);
    });

    // Status filter buttons (pass/fail/skip)
    document.querySelectorAll('.filter-btn[data-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        var filter = btn.getAttribute('data-filter') || 'all';
        if (filter === 'all') {
          window.__activeStatuses = new Set(['all']);
          document.querySelectorAll('.filter-btn[data-filter]').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
        } else {
          window.__activeStatuses.delete('all');
          document.querySelectorAll('.filter-btn[data-filter="all"]').forEach(b => b.classList.remove('active'));
          if (window.__activeStatuses.has(filter)) {
            window.__activeStatuses.delete(filter);
            btn.classList.remove('active');
          } else {
            window.__activeStatuses.add(filter);
            btn.classList.add('active');
          }
          if (window.__activeStatuses.size === 0) {
            window.__activeStatuses = new Set(['all']);
            document.querySelector('.filter-btn[data-filter="all"]').classList.add('active');
          }
        }
        applyFilters();
      });
    });

    // Render type filter buttons dynamically
    renderTypeFilterButtons();

    // Render tag filter buttons dynamically
    renderTagFilterButtons();
  }

  function renderTypeFilterButtons() {
    var typeGroup = document.getElementById('typeFilterGroup');
    if (!typeGroup) return;
    var types = collectTestTypes();
    var typeNames = Object.keys(types).sort();
    if (typeNames.length <= 1 && typeNames[0] === 'other') {
      // No meaningful types detected, keep a simple UI/API split
      typeGroup.innerHTML =
        '<button class="filter-btn type-btn active" data-type="all">All</button>' +
        '<button class="filter-btn type-btn" data-type="ui">UI</button>' +
        '<button class="filter-btn type-btn" data-type="api">API</button>';
    } else {
      var html = '<button class="filter-btn type-btn active" data-type="all">All</button>';
      var order = ['ui', 'api', 'e2e', 'unit', 'other'];
      order.forEach(function(t) {
        if (types[t]) {
          var label = t === 'other' ? 'Other' : t.toUpperCase();
          html += '<button class="filter-btn type-btn" data-type="' + t + '">' + label + ' <span style="font-size:0.62rem">' + types[t] + '</span></button>';
        }
      });
      typeGroup.innerHTML = html;
    }
    typeGroup.querySelectorAll('.type-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        window.__typeFilter = btn.getAttribute('data-type') || 'all';
        typeGroup.querySelectorAll('.type-btn').forEach(function(b) { b.classList.remove('active'); });
        btn.classList.add('active');
        applyFilters();
      });
    });
  }

  function renderTagFilterButtons() {
    var tagGroup = document.getElementById('tagFilterGroup');
    var tagDivider = document.getElementById('tagFilterDivider');
    if (!tagGroup) return;
    var allTags = collectAllTags();
    if (allTags.length === 0) {
      tagGroup.style.display = 'none';
      if (tagDivider) tagDivider.style.display = 'none';
      return;
    }
    if (tagDivider) tagDivider.style.display = '';
    var html = '';
    var maxVisible = 8;
    for (var i = 0; i < allTags.length; i++) {
      var item = allTags[i];
      html += '<button class="tag-btn" data-tag="' + escHtml(item.tag) + '">' + escHtml(item.tag) + '<span class="tag-count">' + item.count + '</span></button>';
    }
    if (allTags.length > maxVisible) {
      html += '<button class="tag-expand-btn" id="tagExpandBtn">+' + (allTags.length - maxVisible) + ' more</button>';
    }
    tagGroup.innerHTML = html;

    // Expand/collapse
    if (allTags.length > maxVisible) {
      var expandBtn = document.getElementById('tagExpandBtn');
      if (expandBtn) {
        expandBtn.addEventListener('click', function() {
          tagGroup.classList.toggle('expanded');
          expandBtn.textContent = tagGroup.classList.contains('expanded') ? 'Show less' : '+' + (allTags.length - maxVisible) + ' more';
        });
      }
    }

    // Tag toggle
    tagGroup.querySelectorAll('.tag-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var tag = btn.getAttribute('data-tag');
        if (window.__activeTags.has(tag)) {
          window.__activeTags.delete(tag);
          btn.classList.remove('active');
        } else {
          window.__activeTags.add(tag);
          btn.classList.add('active');
        }
        applyFilters();
      });
    });
  }

  // Allow clicking tag pills on test rows to activate that tag filter
  window.filterByTag = function(tag) {
    if (!tag) return;
    window.__activeTags = window.__activeTags || new Set();
    window.__activeTags.add(tag);
    // Activate the tag button in the filter bar
    document.querySelectorAll('.tag-btn').forEach(function(btn) {
      if (btn.getAttribute('data-tag') === tag) btn.classList.add('active');
    });
    applyFilters();
    // Scroll filter bar into view
    var fb = document.querySelector('.filter-bar');
    if (fb) fb.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  window.expandAllSuites = function() {
    document.querySelectorAll('.suite-body').forEach(b => b.classList.add('open'));
    document.querySelectorAll('.suite-toggle').forEach(t => t.classList.add('open'));
  };
  window.collapseAllSuites = function() {
    document.querySelectorAll('.suite-body').forEach(b => b.classList.remove('open'));
    document.querySelectorAll('.suite-toggle').forEach(t => t.classList.remove('open'));
  };
  window.jumpToFailed = function() {
    var pageBtn = document.querySelector('.page-nav-btn[data-page="tests"]');
    if (pageBtn) pageBtn.click();
    var btn = document.querySelector('.tab-btn[data-tab="failed"]');
    if (btn) { btn.click(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  };
  window.toggleSuite = function(header) {
    const body = header.nextElementSibling;
    const toggle = header.querySelector('.suite-toggle');
    if (!body || !toggle) return;
    body.classList.toggle('open');
    toggle.classList.toggle('open');
    header.setAttribute('aria-expanded', body.classList.contains('open') ? 'true' : 'false');
  };
  window.toggleTestDetail = function(header) {
    var body = header.nextElementSibling;
    var toggle = header.querySelector('.suite-toggle');
    if (!body) return;
    body.classList.toggle('open');
    if (toggle) toggle.classList.toggle('open');
    var open = body.classList.contains('open');
    header.setAttribute('aria-expanded', open ? 'true' : 'false');
    var block = header.closest('#suitesContainer .test-detail-block');
    if (block) setLocationHash(open ? 'tests/' + block.getAttribute('data-id') : 'tests');
  };
  window.toggleScreenshotGallery = function(button) {
    const panel = document.getElementById(button.getAttribute('data-target'));
    if (!panel) return;
    panel.classList.toggle('open');
    const isOpen = panel.classList.contains('open');
    const total = panel.querySelectorAll('img').length;
    button.textContent = isOpen ? 'Hide screenshots (' + total + ')' : 'Show all screenshots (' + total + ')';
  };

  // Gallery
  function stopGalleryPlay() {
    if (galleryState.timer) { clearTimeout(galleryState.timer); galleryState.timer = null; }
    const btn = document.getElementById('galleryPlay');
    if (btn) btn.textContent = '\\u25b6 Play';
  }
  function renderGalleryFrame() {
    if (!galleryState.items.length) return;
    const image = document.getElementById('galleryImage');
    const video = document.getElementById('galleryVideo');
    const item = galleryState.items[galleryState.index];
    const src = normalizeMediaPath((item && item.src) || '');
    if ((item && item.type) === 'video') {
      image.style.display = 'none'; video.style.display = 'block';
      if (video.src !== src) video.src = src;
    } else {
      video.pause(); video.style.display = 'none'; image.style.display = 'block'; image.src = src;
    }
    document.getElementById('galleryCounter').textContent = (galleryState.index + 1) + ' / ' + galleryState.items.length;
    document.getElementById('galleryTitle').textContent = (item && item.label) ? item.label : (galleryState.title || 'Gallery');
    document.getElementById('galleryPrev').disabled = galleryState.index <= 0;
    document.getElementById('galleryNext').disabled = galleryState.index >= galleryState.items.length - 1;
  }
  function openGallery(items, index, title) {
    if (!Array.isArray(items) || items.length === 0) return;
    galleryState.items = items;
    galleryState.index = Math.max(0, Math.min(index, items.length - 1));
    galleryState.title = title || 'Gallery';
    document.getElementById('galleryOverlay').classList.add('open');
    renderGalleryFrame();
  }
  function closeGallery() {
    stopGalleryPlay();
    document.getElementById('galleryVideo').pause();
    document.getElementById('galleryOverlay').classList.remove('open');
  }
  function nextGallery() { if (galleryState.index < galleryState.items.length - 1) { galleryState.index++; renderGalleryFrame(); } }
  function prevGallery() { if (galleryState.index > 0) { galleryState.index--; renderGalleryFrame(); } }
  function playNextInSequence() {
    if (galleryState.index >= galleryState.items.length - 1) { stopGalleryPlay(); return; }
    galleryState.index++;
    renderGalleryFrame();
    const item = galleryState.items[galleryState.index];
    galleryState.timer = setTimeout(playNextInSequence, (item && item.type === 'video') ? 4500 : 1600);
  }
  function bindGalleryControls() {
    document.getElementById('galleryClose').addEventListener('click', closeGallery);
    document.getElementById('galleryNext').addEventListener('click', nextGallery);
    document.getElementById('galleryPrev').addEventListener('click', prevGallery);
    document.getElementById('galleryPlay').addEventListener('click', () => {
      if (galleryState.timer) { stopGalleryPlay(); return; }
      if (!galleryState.items.length) return;
      document.getElementById('galleryPlay').textContent = '\\u23f9 Stop';
      playNextInSequence();
    });
    document.getElementById('galleryOverlay').addEventListener('click', e => { if (e.target && e.target.id === 'galleryOverlay') closeGallery(); });
    document.addEventListener('keydown', e => {
      if (!document.getElementById('galleryOverlay').classList.contains('open')) return;
      if (e.key === 'Escape') closeGallery();
      if (e.key === 'ArrowRight') nextGallery();
      if (e.key === 'ArrowLeft') prevGallery();
    });
  }
  window.openScreenshotGalleryFromEl = function(img) {
    if (!img) return;
    const encoded = img.getAttribute('data-gallery-items') || '';
    const parsed = encoded ? JSON.parse(decodeURIComponent(encoded)) : [];
    const items = Array.isArray(parsed) ? parsed.map(e => typeof e === 'string' ? { type: 'image', src: e, label: 'Screenshot' } : e) : [];
    openGallery(items, Number(img.getAttribute('data-gallery-index') || '0'), 'Screenshot Gallery');
  };

  // ─── Links to a view: #/<page> or #/tests/<test id> ───
  function setLocationHash(path) {
    if (history.replaceState) history.replaceState(null, '', '#/' + path);
  }

  function openFromLocationHash() {
    var parts = (location.hash || '').replace(/^#\\/?/, '').split('/');
    var navBtn = parts[0] && document.querySelector('.page-nav-btn[data-page="' + parts[0].replace(/[^a-z-]/g, '') + '"]');
    if (!navBtn) return;
    navBtn.click();
    if (parts[0] !== 'tests' || !parts[1]) return;
    var block = document.querySelector('#suitesContainer .test-detail-block[data-id="' + parts[1].replace(/[^A-Za-z0-9_-]/g, '') + '"]');
    if (!block) return;
    var suiteBody = block.closest('.suite-body');
    if (suiteBody && !suiteBody.classList.contains('open')) toggleSuite(suiteBody.previousElementSibling);
    var header = block.querySelector('.test-detail-header');
    if (header && header.getAttribute('aria-expanded') !== 'true') toggleTestDetail(header);
    block.scrollIntoView({ block: 'start' });
    if (header) header.focus();
  }

  // Elements drawn as role="button" (expandable rows) respond to Enter and Space like real buttons.
  document.addEventListener('keydown', function(e) {
    var el = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && el && el.getAttribute && el.getAttribute('role') === 'button' && el.tagName !== 'BUTTON') {
      e.preventDefault();
      el.click();
    }
  });

  function initPageNav() {
    document.querySelectorAll('.page-nav-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var page = btn.getAttribute('data-page');
        document.querySelectorAll('.page-nav-btn').forEach(function(b) { b.classList.remove('active'); b.removeAttribute('aria-current'); });
        document.querySelectorAll('.page-panel').forEach(function(p) { p.classList.remove('active'); });
        btn.classList.add('active');
        btn.setAttribute('aria-current', 'page');
        if (page) setLocationHash(page);
        var panel = document.getElementById('page-' + page);
        if (panel) panel.classList.add('active');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  // Scroll to top
  const scrollTopBtn = document.getElementById('scrollTopBtn');
  window.addEventListener('scroll', function() {
    scrollTopBtn.classList.toggle('visible', window.scrollY > 400);
  });
  scrollTopBtn.addEventListener('click', function() { window.scrollTo({ top: 0, behavior: 'smooth' }); });
`;
}
