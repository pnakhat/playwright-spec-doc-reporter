import { test, expect } from "./fixtures.js";
import path from "path";
import { fileURLToPath } from "url";

// The demo compares with examples/js-es6-demo/spec-doc-baseline, an older version of the suite
// (see its README): one test removed, one new, one renamed, one with reworded steps, one screenshot changed.

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPORT_URL = `file://${path.join(__dirname, "../../examples/js-es6-demo/spec-doc-report/index.html")}`;

test.beforeEach(async ({ page }) => {
  await page.goto(REPORT_URL);
  await page.locator('[data-page="changes"]').click();
  await expect(page.locator("#page-changes")).toHaveClass(/active/);
});

test.describe("Changes page (Behaviour Diff)", () => {
  test("nav button shows the number of changed scenarios", async ({ page }) => {
    const badge = page.locator("#navChanges .nav-count");
    await expect(page.locator("#navChanges")).toBeVisible();
    await expect(badge).toHaveText(/^\d+$/);
    await expect(badge).toHaveClass(/nav-count-high/);
  });

  test("names the baseline and the review status", async ({ page }) => {
    await expect(page.locator(".bd-title")).toContainText("Behaviour changes");
    await expect(page.locator(".bd-head")).toContainText("spec-doc-baseline");
    await expect(page.locator(".bd-pill")).toBeVisible();
  });

  test("shows a removed scenario with a coverage warning", async ({ page }) => {
    const card = page.locator(".bd-card", { hasText: "guest can check out without an account" });
    await expect(card).toHaveClass(/bd-sev-high/);
    await expect(card.locator(".bd-kind-removed")).toBeVisible();
    await expect(card).toContainText("No test covers this behaviour any more");
    await expect(card.locator(".bd-beh-removed").first()).toBeVisible();
  });

  test("shows new and renamed scenarios", async ({ page }) => {
    await expect(page.locator(".bd-card", { hasText: "user can remove item from cart" }).locator(".bd-kind-added")).toBeVisible();
    const renamed = page.locator(".bd-card", { hasText: "user can sort products by price" });
    await expect(renamed.locator(".bd-was")).toContainText("low to high");
  });

  test("marks added and reworded behaviours", async ({ page }) => {
    const card = page.locator(".bd-card", { hasText: "complete checkout with one item" });
    await expect(card.locator(".bd-beh-added")).toContainText("User fills in personal details");
    await expect(card.locator(".bd-beh-reworded")).toContainText("User adds the first item to cart");
    await expect(card.locator(".bd-beh-reworded .bd-beh-was")).toContainText("User puts the first item to basket");
  });

  test("shows before and after screenshots with a heatmap that can be hidden", async ({ page }) => {
    const card = page.locator(".bd-card", { hasText: "back button on detail page returns to inventory" });
    await expect(card.locator(".bd-shot")).toHaveCount(2);
    const before = card.locator(".bd-shot img").first();
    await before.scrollIntoViewIfNeeded();
    await expect.poll(() => before.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await expect(card.locator("canvas.bd-heat")).toBeVisible();
    await page.locator("#bdHeat").uncheck();
    await expect(page.locator(".bd-card", { hasText: "back button on detail page" }).locator("canvas.bd-heat")).toBeHidden();
  });

  test("filters by kind of change and by search", async ({ page }) => {
    await page.locator('[data-bd-kind="removed"]').click();
    await expect(page.locator('[data-bd-kind="removed"]')).toHaveAttribute("aria-pressed", "true");
    const cards = page.locator(".bd-card");
    await expect(cards.first()).toBeVisible();
    for (const card of await cards.all()) await expect(card.locator(".bd-kind-removed")).toBeVisible();

    await page.locator('[data-bd-kind="removed"]').click();
    await page.locator("#bdSearch").fill("checkout with one item");
    await expect(cards).toHaveCount(1);
    await page.locator("#bdSearch").fill("no such change anywhere");
    await expect(page.locator(".bd-empty-small")).toBeVisible();
  });

  test("approve form produces the CLI command and the approvals entry", async ({ page }) => {
    await page.locator("#bdApprover").fill("Demo Reviewer");
    await page.locator("#bdNote").fill("Expected for the release");
    await page.getByRole("button", { name: "Approve changes" }).click();
    const out = page.locator("#bdApproveOut");
    await expect(out).toBeVisible();
    await expect(out.locator("pre").first()).toContainText(/approve --by "Demo Reviewer" --hash [0-9a-f]{16} --note "Expected for the release"/);
    await expect(out.locator("pre").nth(1)).toContainText('"approvedBy": "Demo Reviewer"');
    await expect(out.locator('a[download="spec-doc-approvals.json"]')).toHaveAttribute("href", /^data:application\/json/);
  });

  test("Open test link goes to the test on the Tests page", async ({ page }) => {
    await page.locator(".bd-card", { hasText: "user can remove item from cart" }).getByRole("link", { name: /Open test/ }).click();
    await expect(page.locator("#page-tests")).toHaveClass(/active/);
    await expect(page.locator(".test-detail-header[aria-expanded='true']").first()).toBeVisible();
  });

  test("page can be opened from its URL", async ({ page }) => {
    await page.goto(REPORT_URL + "#/changes");
    await expect(page.locator("#page-changes")).toHaveClass(/active/);
  });
});
