import { test, expect } from "./fixtures.js";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPORT_URL = `file://${path.join(__dirname, "../../examples/js-es6-demo/spec-doc-report/index.html")}`;

test.beforeEach(async ({ page }) => {
  await page.goto(REPORT_URL);
});

// ---------------------------------------------------------------------------
// Topbar
// ---------------------------------------------------------------------------

test.describe("Topbar", () => {
  test("shows report title", async ({ page }) => {
    await expect(page.locator("#brand-title")).toContainText("Multi-Browser Stress Test Report");
  });

  test("shows run date and duration", async ({ page }) => {
    await expect(page.locator("#meta-time")).not.toBeEmpty();
    await expect(page.locator("#meta-duration")).not.toBeEmpty();
  });

  test("shows Playwright Reporter label", async ({ page }) => {
    await expect(page.locator(".topbar-brand-subtitle")).toContainText("Spec Documentation");
  });

  test("theme toggle button cycles through themes", async ({ page }) => {
    const html = page.locator("html");
    const btn = page.locator("#btnThemeToggle");

    await expect(html).toHaveAttribute("data-theme", "dark-glossy");
    await btn.click();
    await expect(html).toHaveAttribute("data-theme", "light");
    await btn.click();
    await expect(html).toHaveAttribute("data-theme", "dark-glossy");
  });

  test("print button exists", async ({ page }) => {
    await expect(page.locator("#btnExportPdf")).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------

test.describe("Tab Navigation", () => {
  test("overview tab is active on load", async ({ page }) => {
    await expect(page.locator('[data-page="overview"]')).toHaveClass(/active/);
    await expect(page.locator("#page-overview")).toHaveClass(/active/);
  });

  test("switching to Tests tab shows tests panel", async ({ page }) => {
    await page.locator('[data-page="tests"]').click();
    await expect(page.locator("#page-tests")).toHaveClass(/active/);
    await expect(page.locator("#page-overview")).not.toHaveClass(/active/);
  });

  // Parameterize the 4 remaining "tab shows panel" tests — each follows the same pattern.
  for (const { tabName, panelId } of [
    { tabName: "ai",     panelId: "#page-ai"     },
    { tabName: "trends", panelId: "#page-trends"  },
    { tabName: "docs",   panelId: "#page-docs"    },
  ]) {
    test(`switching to ${tabName} tab shows its panel`, async ({ page }) => {
      await page.locator(`[data-page="${tabName}"]`).click();
      await expect(page.locator(panelId)).toHaveClass(/active/);
    });
  }

  test("only one page panel is active at a time", async ({ page }) => {
    await page.locator('[data-page="tests"]').click();
    const activePanels = page.locator(".page-panel.active");
    await expect(activePanels).toHaveCount(1);
  });
});

// ---------------------------------------------------------------------------
// Overview Page
// ---------------------------------------------------------------------------

test.describe("Overview Page", () => {
  test("donut chart shows a pass rate percentage", async ({ page }) => {
    // Assert via the embedded report data rather than DOM text to avoid template brittleness
    const hasPercent = await page.evaluate(() =>
      /\d+(\.\d+)?%/.test(document.getElementById("donut-pct")?.textContent ?? ""),
    );
    expect(hasPercent).toBe(true);
  });

  test("hero title is populated from report data", async ({ page }) => {
    // Assert non-empty via evaluate so this test doesn't depend on exact DOM selector text
    const heroText = await page.evaluate(
      () => document.getElementById("hero-title")?.textContent?.trim() ?? "",
    );
    expect(heroText.length).toBeGreaterThan(0);
  });

  test("stats grid renders cards", async ({ page }) => {
    const cards = page.locator("#stats-grid .stat-card");
    await expect(cards).not.toHaveCount(0);
  });

  test("progress bar section is rendered", async ({ page }) => {
    await expect(page.locator(".progress-stack")).toBeVisible();
    await expect(page.locator(".progress-seg").first()).toBeVisible();
  });

  test("footer is rendered", async ({ page }) => {
    await expect(page.locator("#footer")).not.toBeEmpty();
  });
});

// ---------------------------------------------------------------------------
// Tests Page
// ---------------------------------------------------------------------------

test.describe("Tests Page", () => {
  test.beforeEach(async ({ page, testsPage }) => {
    await testsPage.navigateToTests(page);
  });

  test("suites container renders test rows", async ({ page }) => {
    const suites = page.locator("#suitesContainer .suite-block");
    await expect(suites).not.toHaveCount(0);
  });

  // Parameterize: all four status filter buttons share the same visibility pattern.
  for (const filter of ["all", "passed", "failed", "skipped"]) {
    test(`${filter} filter button is visible`, async ({ page }) => {
      await expect(page.locator(`.filter-btn[data-filter="${filter}"]`)).toBeVisible();
    });
  }

  test("All filter is active by default", async ({ page }) => {
    await expect(page.locator('.filter-btn[data-filter="all"]')).toHaveClass(/active/);
  });

  test("search input is visible", async ({ page }) => {
    await expect(page.locator("#search-input")).toBeVisible();
  });

  test("searching filters visible suites", async ({ page }) => {
    // Read the first test name via evaluate to avoid auto-wait on potentially hidden elements
    const firstTestName = await page.evaluate(() => {
      const el = document.querySelector("#suitesContainer .test-detail-block .suite-name");
      return el?.textContent?.trim() ?? null;
    });
    const searchTerm = firstTestName?.split(/\s+/)[0] ?? "can";
    const allCount = await page.locator("#suitesContainer .suite-block").count();
    const input = page.locator("#search-input");
    await input.fill(searchTerm);
    // Wait for at least one suite to become visible rather than using a fixed timeout
    await expect(page.locator("#suitesContainer .suite-block:visible").first()).toBeVisible();
    const visibleCount = await page.locator("#suitesContainer .suite-block:visible").count();
    expect(visibleCount).toBeGreaterThan(0);
    expect(visibleCount).toBeLessThanOrEqual(allCount);
  });

  test("clearing search restores all suites", async ({ page }) => {
    const input = page.locator("#search-input");
    const allCount = await page.locator("#suitesContainer .suite-block").count();
    const firstTestName = await page.evaluate(() => {
      const el = document.querySelector("#suitesContainer .test-detail-block .suite-name");
      return el?.textContent?.trim() ?? null;
    });
    const searchTerm = firstTestName?.split(/\s+/)[0] ?? "can";
    await input.fill(searchTerm);
    await input.fill("");
    // Assert deterministically: after clearing all suites must be visible
    await expect(page.locator("#suitesContainer .suite-block").first()).toBeVisible();
    const visibleCount = await page.locator("#suitesContainer .suite-block:visible").count();
    expect(visibleCount).toBe(allCount);
  });

  test("expand all shows test detail blocks inside suites", async ({ page, testsPage }) => {
    await testsPage.expandAll(page);
  });

  test("collapse all hides test detail blocks", async ({ page, testsPage }) => {
    await testsPage.expandAll(page);
    await page.getByRole("button", { name: "Collapse All" }).click();
    const suiteBody = page.locator("#suitesContainer .suite-body").first();
    await expect(suiteBody).not.toHaveClass(/open/);
  });

  test("main tabs exist (All, Failed, Passed, etc.)", async ({ page }) => {
    await expect(page.locator("#mainTabs")).not.toBeEmpty();
  });

  test("Expand All and Collapse All buttons are visible on the All tab", async ({ page }) => {
    await expect(page.locator(".section-actions")).toBeVisible();
  });

  // Parameterize: section-actions is hidden on every non-All tab.
  for (const tab of ["failed", "passed", "skipped", "healing"]) {
    test(`Expand All and Collapse All buttons are hidden on the ${tab} tab`, async ({ page }) => {
      await page.locator(`.tab-btn[data-tab="${tab}"]`).click();
      await expect(page.locator(".section-actions")).not.toBeVisible();
    });
  }

  test("switching from any tab back to All restores Expand/Collapse buttons", async ({ page }) => {
    await page.locator('.tab-btn[data-tab="failed"]').click();
    await page.locator('.tab-btn[data-tab="all"]').click();
    await expect(page.locator(".section-actions")).toBeVisible();
  });

  // ── Filter + expand regression ──────────────────────────────────────────────

  test("applying a status filter auto-expands suites containing matching tests", async ({ page }) => {
    await page.locator('.filter-btn[data-filter="failed"]').click();
    // Wait for suites to reflect the filter state without a fixed timeout
    await expect(page.locator("#suitesContainer .suite-block:visible").first()).toBeVisible();

    const visibleSuites = page.locator("#suitesContainer .suite-block:visible");
    const suiteCount = await visibleSuites.count();
    expect(suiteCount).toBeGreaterThan(0);

    for (let i = 0; i < suiteCount; i++) {
      const body = visibleSuites.nth(i).locator(".suite-body");
      await expect(body).toHaveClass(/open/);
    }
  });

  test("test cards inside a filtered suite can be expanded by clicking", async ({ page }) => {
    await page.locator('.filter-btn[data-filter="failed"]').click();
    await expect(page.locator("#suitesContainer .suite-block:visible").first()).toBeVisible();

    const firstTestHeader = page
      .locator("#suitesContainer .suite-block:visible .test-detail-block:visible .test-detail-header")
      .first();
    const firstTestBody = page
      .locator("#suitesContainer .suite-block:visible .test-detail-block:visible .test-detail-body")
      .first();

    const isAlreadyOpen = await firstTestBody.evaluate(el => el.classList.contains("open"));
    if (isAlreadyOpen) {
      await firstTestHeader.click();
      await expect(firstTestBody).not.toHaveClass(/open/);
    }

    await firstTestHeader.click();
    await expect(firstTestBody).toHaveClass(/open/);
  });

  test("clearing filter back to All does not collapse suites the user had open", async ({ page }) => {
    const firstSuiteHeader = page.locator("#suitesContainer .suite-block .suite-header").first();
    const firstSuiteBody = page.locator("#suitesContainer .suite-block .suite-body").first();
    if (!(await firstSuiteBody.evaluate(el => el.classList.contains("open")))) {
      await firstSuiteHeader.click();
    }
    await expect(firstSuiteBody).toHaveClass(/open/);

    await page.locator('.filter-btn[data-filter="failed"]').click();
    await expect(page.locator("#suitesContainer .suite-block:visible").first()).toBeVisible();
    await page.locator('.filter-btn[data-filter="all"]').click();
    await expect(page.locator("#suitesContainer .suite-block").first()).toBeVisible();

    await expect(firstSuiteBody).toHaveClass(/open/);
  });

  // ── Sample report must contain both API and UI tests (it backs the live demo link) ──

  test("type filter offers both UI and API", async ({ page }) => {
    await expect(page.locator('#typeFilterGroup .type-btn[data-type="ui"]')).toBeVisible();
    await expect(page.locator('#typeFilterGroup .type-btn[data-type="api"]')).toBeVisible();
  });

  test("API type filter shows only API tests, with inline request/response", async ({ page }) => {
    await page.locator('#typeFilterGroup .type-btn[data-type="api"]').click();
    const visible = page.locator("#suitesContainer .test-detail-block:visible");
    await expect(visible.first()).toBeVisible();
    const types = await visible.evaluateAll(rows => [...new Set(rows.map(r => r.getAttribute("data-type")))]);
    expect(types).toEqual(["api"]);
    await expect(page.locator("#suitesContainer .api-section .api-method").first()).toBeAttached();
  });

  test("clicking a suite header toggles its body open/closed", async ({ page }) => {
    const suiteBlock = page.locator("#suitesContainer .suite-block").first();
    const suiteBody = suiteBlock.locator(".suite-body");
    const suiteHeader = suiteBlock.locator(".suite-header");
    const isOpen = await suiteBody.evaluate(el => el.classList.contains("open"));
    if (isOpen) {
      await suiteHeader.click();
      await expect(suiteBody).not.toHaveClass(/open/);
    }
    await suiteHeader.click();
    await expect(suiteBody).toHaveClass(/open/);
  });
});

// ---------------------------------------------------------------------------
// Docs Page (Docs Studio: tree, search, filters, export)
// ---------------------------------------------------------------------------

test.describe("Docs Page", () => {
  test.beforeEach(async ({ page, docsPage }) => {
    await docsPage.navigateToDocs(page);
  });

  const preview = (page: import("@playwright/test").Page) =>
    page.waitForFunction(() => ((document.getElementById("dsPreview") as HTMLIFrameElement)?.srcdoc ?? "").length > 0)
      .then(() => page.locator("#dsPreview").evaluate((el: HTMLIFrameElement) => el.srcdoc));

  test("tree lists every feature, all included by default", async ({ page }) => {
    const features = page.locator("#dsTree .ds-row-feat");
    expect(await features.count()).toBeGreaterThan(0);
    await expect(page.locator("#dsAll")).toBeChecked();
    await expect(page.locator("#dsTree .ds-row-feat .ds-cb:not(:checked)")).toHaveCount(0);
    await expect(page.locator("#dsExportCount")).toContainText("scenario");
  });

  test("expanding a feature shows its scenarios", async ({ page }) => {
    await expect(page.locator("#dsTree .ds-row-sc")).toHaveCount(0);
    await page.locator("#dsTree [data-ds-open]").first().click();
    expect(await page.locator("#dsTree .ds-row-sc").count()).toBeGreaterThan(0);
  });

  test("live preview is a styled document with a contents list and scenario cards", async ({ page }) => {
    const html = await preview(page);
    expect(html).toContain('class="cover"');
    expect(html).toContain('class="toc"');
    expect(html).toContain('class="scenario"');
  });

  test("search narrows the tree and highlights the match", async ({ page }) => {
    const name = ((await page.locator("#dsTree .ds-feat-name").first().textContent()) ?? "").trim();
    const term = name.slice(0, Math.min(5, name.length)).toLowerCase();
    await page.locator("#dsSearch").fill(term);
    await expect(page.locator("#dsTree mark").first()).toBeVisible();
    await page.locator("#dsSearch").fill("zz-no-such-scenario-zz");
    await expect(page.locator("#dsTree .ds-empty")).toBeVisible();
    await page.locator("#dsTree [data-ds-action=clear]").click();
    await expect(page.locator("#dsTree .ds-row-feat").first()).toBeVisible();
  });

  test("Passed chip leaves only passed scenarios in the tree and export", async ({ page }) => {
    await page.locator('[data-ds-status="passed"]').click();
    await expect(page.locator('[data-ds-status="passed"]')).toHaveAttribute("aria-pressed", "true");
    await page.locator("[data-ds-action=expand]").click();
    expect(await page.locator("#dsTree .ds-st-passed").count()).toBeGreaterThan(0);
    await expect(page.locator("#dsTree .ds-st:not(.ds-st-passed)")).toHaveCount(0);
    // The preview re-renders shortly after a filter change: poll, don't read once.
    await expect.poll(() => page.locator("#dsPreview").evaluate((el: HTMLIFrameElement) => el.srcdoc))
      .not.toMatch(/class="pill (failed|skipped)"/);
  });

  test("a tag filter keeps only scenarios with that tag", async ({ page }) => {
    const tagBox = page.locator("[data-ds-tag]").first();
    test.skip((await tagBox.count()) === 0, "report has no tags");
    await page.locator("#dsTagsPop summary").click();
    const tag = (await tagBox.getAttribute("data-ds-tag"))!;
    await tagBox.check();
    await page.locator("[data-ds-action=expand]").click();
    const rows = page.locator("#dsTree .ds-row-sc");
    const n = await rows.count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) await expect(rows.nth(i).locator(".ds-sc-meta")).toContainText(tag);
  });

  test("unchecking a feature removes it from the document", async ({ page }) => {
    const first = page.locator("#dsTree .ds-row-feat").first();
    const name = ((await first.locator(".ds-feat-name").textContent()) ?? "").trim();
    await page.locator('[data-ds-view="md"]').click();
    await expect(page.locator("#dsMarkdown")).toContainText("## " + name);
    await first.locator(".ds-cb").uncheck();
    await expect(page.locator("#dsAll")).not.toBeChecked();
    await expect(page.locator("#dsMarkdown")).not.toContainText("## " + name);
  });

  test("unchecking everything disables the downloads", async ({ page }) => {
    await page.locator("#dsAll").uncheck();
    await expect(page.locator("#dsExportCount")).toContainText("0 scenarios");
    await expect(page.locator('.ds-split > [data-ds-dl="html"]')).toBeDisabled();
  });

  test("turning off test status removes status pills from the document", async ({ page }) => {
    expect(await preview(page)).toContain('class="pill ');
    await page.locator(".ds-main-head details summary", { hasText: "Options" }).click();
    await page.locator('label.ds-switch:has([data-ds-opt="status"])').click();
    await expect.poll(() => page.locator("#dsPreview").evaluate((el: HTMLIFrameElement) => el.srcdoc)).not.toContain('class="pill ');
  });

  test("Download HTML saves a self-contained document", async ({ page }) => {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator('.ds-split > [data-ds-dl="html"]').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.html$/);
    const fs = await import("fs");
    const html = fs.readFileSync((await download.path())!, "utf8");
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain('class="scenario"');
  });

  test("arrow keys move through the tree", async ({ page }) => {
    const rows = page.locator("#dsTree [data-ds-row]");
    test.skip((await rows.count()) < 2, "needs two features");
    await rows.first().focus();
    await page.keyboard.press("ArrowDown");
    await expect(rows.nth(1)).toBeFocused();
  });
});

// ---------------------------------------------------------------------------
// Scroll to Top
// ---------------------------------------------------------------------------

test.describe("Scroll to Top", () => {
  test.beforeEach(async ({ page, testsPage }) => {
    // Tests page has many rows — enough height to scroll
    await testsPage.navigateToTests(page);
    await testsPage.expandAll(page);
  });

  test("scroll-top button appears after scrolling down", async ({ page }) => {
    await expect(page.locator("#scrollTopBtn")).not.toHaveClass(/visible/);
    await page.evaluate(() => window.scrollTo({ top: 600, behavior: "instant" }));
    await page.waitForFunction(() => window.scrollY > 400);
    await expect(page.locator("#scrollTopBtn")).toHaveClass(/visible/);
  });

  test("scroll-top button scrolls page back to top", async ({ page }) => {
    await page.evaluate(() => window.scrollTo({ top: 600, behavior: "instant" }));
    await page.waitForFunction(() => window.scrollY > 400);
    await page.locator("#scrollTopBtn").click();
    await page.waitForFunction(() => window.scrollY === 0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
});

