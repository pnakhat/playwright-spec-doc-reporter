export function getMarkup(): string {
  return `
<header class="topbar">
  <div class="topbar-brand">
    <div class="topbar-logo">&#127917;</div>
    <div class="topbar-brand-text">
      <h1 id="brand-title"></h1>
      <span class="topbar-brand-subtitle">Spec Documentation</span>
    </div>
  </div>
  <div class="topbar-right">
    <div class="topbar-meta">
      <span class="topbar-meta-item" id="meta-time"></span>
      <span class="topbar-meta-sep"></span>
      <span class="topbar-meta-item" id="meta-duration"></span>
    </div>
    <button class="btn-theme-toggle" id="btnThemeToggle" title="Change theme" aria-label="Change theme">&#9728;&#65039;</button>
    <button class="btn-sm btn-share" id="btnShare">&#128279; Share</button>
    <button class="btn-sm btn-export" id="btnExportPdf">&#11014; Export</button>
  </div>
</header>

<section id="failure-banner" class="failure-banner" aria-label="Failures">
  <div class="failure-banner-msg" id="banner-msg"></div>
  <button class="failure-banner-btn" onclick="jumpToFailed()">View failures &#8594;</button>
</section>

<nav class="page-nav" id="pageNav" aria-label="Report sections">
  <button class="page-nav-btn active" data-page="overview" aria-current="page">&#128202; Overview</button>
  <button class="page-nav-btn" data-page="tests">&#129514; Tests</button>
  <button class="page-nav-btn" data-page="ai">&#129302; AI Insights</button>
  <button class="page-nav-btn" data-page="trends">&#128200; Trends</button>
  <button class="page-nav-btn" data-page="docs">&#128203; Docs</button>
  <button class="page-nav-btn" id="navChanges" data-page="changes" style="display:none">&#128256; Changes <span class="nav-count"></span></button>
  <button class="page-nav-btn" id="navTraceability" data-page="traceability">&#128279; Traceability</button>
</nav>

<main class="container">

  <!-- Overview Page -->
  <div class="page-panel active" id="page-overview">
    <div class="hero">
      <div class="hero-left">
        <div class="hero-title" id="hero-title"></div>
        <div class="hero-subtitle" id="hero-subtitle"></div>
        <div class="hero-status" id="hero-status"></div>
        <div class="env-row" id="env-row"></div>
      </div>
      <div class="donut-wrap">
        <svg width="130" height="130" viewBox="0 0 120 120">
          <circle cx="60" cy="60" r="54" fill="none" stroke="var(--border2)" stroke-width="10"></circle>
          <circle id="donut-pass" cx="60" cy="60" r="54" fill="none" stroke="var(--pass)" stroke-width="10" stroke-linecap="round" stroke-dasharray="0" stroke-dashoffset="0"></circle>
        </svg>
        <div class="donut-center">
          <div class="donut-pct" id="donut-pct">0%</div>
          <div class="donut-label">passed</div>
        </div>
      </div>
    </div>

    <div class="stats-grid" id="stats-grid"></div>

    <div class="progress-section">
      <div class="progress-stack" id="progress-stack"></div>
      <div class="progress-labels" id="progress-labels"></div>
    </div>

    <section class="section" id="test-health-section" style="margin-bottom:1rem"></section>

    <div class="bdd-summary-bar" id="bdd-summary"></div>

    <section class="section" id="healer-activity-section"></section>

    <section class="section" id="exec-summary-section"></section>

    <section class="section" id="agentic-insights-section" style="display:none"></section>
  </div>

  <!-- Tests Page -->
  <div class="page-panel" id="page-tests">
    <div class="section">
      <div class="section-header">
        <div class="section-title">Features &amp; Scenarios</div>
        <div class="section-actions">
          <button class="btn-sm" onclick="expandAllSuites()">Expand All</button>
          <button class="btn-sm" onclick="collapseAllSuites()">Collapse All</button>
        </div>
      </div>
      <div class="tabs" id="mainTabs"></div>

      <div class="tab-panel active" id="tab-all">
        <div class="filter-bar">
          <div class="search-wrap">
            <span class="search-icon">&#128269;</span>
            <input class="search-input" id="search-input" type="text" placeholder="Search tests by name, file, tag, or error...">
            <span class="search-result-count" id="search-result-count"></span>
          </div>
          <div class="filter-group">
            <button class="filter-btn active" data-filter="all">All</button>
            <button class="filter-btn filter-btn-pass" data-filter="passed">PASSED</button>
            <button class="filter-btn filter-btn-fail" data-filter="failed">FAILED</button>
            <button class="filter-btn filter-btn-skip" data-filter="skipped">SKIPPED</button>
            <button class="filter-btn filter-btn-flaky" data-filter="flaky">FLAKY</button>
          </div>
          <div class="filter-divider"></div>
          <div class="filter-group" id="typeFilterGroup"></div>
          <div class="filter-divider" id="tagFilterDivider" style="display:none"></div>
          <div class="filter-group tag-filter-group" id="tagFilterGroup"></div>
        </div>
        <div class="suites-container" id="suitesContainer"></div>
      </div>

      <div class="tab-panel" id="tab-failed"><div class="suites-container" id="failedContainer"></div></div>
      <div class="tab-panel" id="tab-passed"><div class="suites-container" id="passedContainer"></div></div>
      <div class="tab-panel" id="tab-skipped"><div class="suites-container" id="skippedContainer"></div></div>
      <div class="tab-panel" id="tab-slow"><div class="slow-list" id="slowContainer"></div></div>
      <div class="tab-panel" id="tab-screenshots"><div class="media-grid" id="screenshotsContainer"></div></div>
      <div class="tab-panel" id="tab-videos"><div class="media-grid" id="videosContainer"></div></div>
      <div class="tab-panel" id="tab-healing"><div id="healingContainer" style="padding:0.75rem"></div></div>
    </div>
  </div>

  <!-- AI Insights Page -->
  <div class="page-panel" id="page-ai">
    <div id="ai-insight-header"></div>
    <section class="section" id="ai-section"></section>
  </div>

  <!-- Trends Page -->
  <div class="page-panel" id="page-trends">
    <div class="trends-header">
      <div class="trends-header-left">
        <div class="trends-page-title">Run History &amp; Trends</div>
        <div class="trends-page-subtitle" id="trends-subtitle">Analyzing patterns across recent test runs</div>
      </div>
      <div class="trends-header-right" id="trends-header-actions"></div>
    </div>
    <div class="trends-charts-row" id="trends-charts-row"></div>
    <div class="trends-history-card" id="trends-rootcause-card">
      <div class="trends-card-title">&#128269; Root-Cause Trends</div>
      <div id="trends-rootcause-body"></div>
    </div>
    <div class="trends-tables-row">
      <div class="trends-table-card" id="trends-regression-card">
        <div class="trends-card-title trends-card-title-fail">&#128683; Test Regressions</div>
        <div id="trends-regression-list"></div>
      </div>
      <div class="trends-table-card" id="trends-perf-card">
        <div class="trends-card-title trends-card-title-warn">&#9201; Performance Changes</div>
        <div id="trends-perf-list"></div>
      </div>
    </div>
    <div class="trends-history-card" id="trends-history-card">
      <div class="trends-card-title">&#10022; Recent Test Runs</div>
      <div id="trends-run-table"></div>
    </div>
  </div>

  <!-- Docs Page ("Docs Studio": tree + search + filters + live export preview) -->
  <div class="page-panel" id="page-docs">
    <div class="ds-toolbar">
      <label class="ds-search">
        <span class="ds-search-icon" aria-hidden="true">&#9906;</span>
        <input id="dsSearch" type="search" placeholder="Search features, scenarios, steps, tags&#8230;" aria-label="Search documentation" autocomplete="off">
        <kbd>/</kbd>
      </label>
      <div class="ds-chips" id="dsStatus" role="group" aria-label="Status"></div>
      <details class="ds-pop" id="dsTagsPop">
        <summary class="ds-chip"><span id="dsTagsLabel">Tags</span> &#9662;</summary>
        <div class="ds-pop-body">
          <div class="ds-seg-ctl" role="group" aria-label="Tag matching">
            <button data-ds-tagmode="any" aria-pressed="true">Any tag</button>
            <button data-ds-tagmode="all" aria-pressed="false">All tags</button>
          </div>
          <div class="ds-tag-list" id="dsTagList"></div>
        </div>
      </details>
    </div>

    <div class="ds-studio">
      <aside class="ds-side" aria-label="Features and scenarios">
        <div class="ds-side-head">
          <label class="ds-all"><input type="checkbox" id="dsAll" class="ds-cb" checked> <span id="dsTreeMeta"></span></label>
          <span class="ds-side-actions">
            <button class="ds-link" data-ds-action="expand">Expand</button>
            <button class="ds-link" data-ds-action="collapse">Collapse</button>
          </span>
        </div>
        <div class="ds-tree" id="dsTree" role="tree" aria-label="Features" aria-multiselectable="true"></div>
      </aside>

      <section class="ds-main" aria-label="Document preview">
        <div class="ds-main-head">
          <div class="ds-seg-ctl" role="group" aria-label="Preview format">
            <button data-ds-view="doc" aria-pressed="true">Document</button>
            <button data-ds-view="md" aria-pressed="false">Markdown</button>
          </div>
          <span class="ds-export-count" id="dsExportCount" aria-live="polite"></span>
          <details class="ds-pop ds-pop-right">
            <summary class="ds-btn">&#9881; Options</summary>
            <div class="ds-pop-body ds-opts">
              <label class="ds-field">Document title<input id="dsOptTitle" type="text"></label>
              <label class="ds-switch"><input type="checkbox" data-ds-opt="status" checked><span></span>Test status</label>
              <label class="ds-switch"><input type="checkbox" data-ds-opt="steps" checked><span></span>Steps</label>
              <label class="ds-switch"><input type="checkbox" data-ds-opt="tags" checked><span></span>Tags</label>
              <label class="ds-switch"><input type="checkbox" data-ds-opt="durations"><span></span>Durations</label>
              <label class="ds-switch"><input type="checkbox" data-ds-opt="screenshots" checked><span></span>Screenshots</label>
            </div>
          </details>
          <div class="ds-split">
            <button class="ds-btn ds-btn-primary" data-ds-dl="html">&#11015; Download HTML</button>
            <details class="ds-pop ds-pop-right">
              <summary class="ds-btn ds-btn-primary ds-split-more" aria-label="More export formats">&#9662;</summary>
              <div class="ds-pop-body ds-menu">
                <button data-ds-dl="html">HTML document</button>
                <button data-ds-dl="md">Markdown (.md)</button>
                <button data-ds-dl="pdf">Print / PDF</button>
              </div>
            </details>
          </div>
        </div>
        <div class="ds-canvas">
          <iframe id="dsPreview" class="ds-preview" title="Documentation preview"></iframe>
          <pre id="dsMarkdown" class="ds-markdown" tabindex="0" hidden></pre>
        </div>
      </section>
    </div>
  </div>

  <!-- Changes Page (Behaviour Diff) -->
  <div class="page-panel" id="page-changes">
    <div class="section bd-section" id="changes-section"></div>
  </div>

  <!-- Traceability Page -->
  <div class="page-panel" id="page-traceability">
    <div class="section" id="traceability-section"></div>
  </div>

  <div class="footer" id="footer"></div>
</main>

<button class="scroll-top" id="scrollTopBtn" title="Back to top" aria-label="Back to top">&#8593;</button>

<div class="gallery-overlay" id="galleryOverlay">
  <div class="gallery-panel" role="dialog" aria-modal="true" aria-label="Screenshot gallery">
    <div class="gallery-head">
      <div class="gallery-head-left">
        <span id="galleryTitle">Gallery</span>
        <span id="galleryCounter" style="color:var(--text3)">1 / 1</span>
      </div>
      <button class="gallery-close-btn" id="galleryClose" title="Close (Esc)">&#10005;</button>
    </div>
    <div class="gallery-body">
      <img class="gallery-image" id="galleryImage" alt="Screenshot" />
      <video class="gallery-video" id="galleryVideo" controls preload="metadata"></video>
    </div>
    <div class="gallery-controls">
      <button class="gallery-btn" id="galleryPrev">&#8592; Prev</button>
      <button class="gallery-btn" id="galleryPlay">&#9654; Play</button>
      <button class="gallery-btn" id="galleryNext">Next &#8594;</button>
    </div>
    <div class="gallery-hint">&#8592; &#8594; keys to navigate &#183; Esc to close</div>
  </div>
</div>

`;
}
