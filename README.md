# playwright-spec-doc-reporter

**Turn your Playwright tests into living documentation that the whole team can read.** Features, scenarios and behaviours, with the screenshots, API calls and an AI root cause for every failure. Export it as Markdown, HTML or PDF, or send results to Jira/Xray.

[![npm version](https://img.shields.io/npm/v/playwright-spec-doc-reporter)](https://www.npmjs.com/package/playwright-spec-doc-reporter)
[![npm downloads](https://img.shields.io/npm/dm/playwright-spec-doc-reporter)](https://www.npmjs.com/package/playwright-spec-doc-reporter)
[![CI](https://github.com/pnakhat/playwright-spec-doc-reporter/actions/workflows/ci.yml/badge.svg)](https://github.com/pnakhat/playwright-spec-doc-reporter/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/pnakhat/playwright-spec-doc-reporter?style=social)](https://github.com/pnakhat/playwright-spec-doc-reporter/stargazers)

**[▶ Open the live report](https://pnakhat.github.io/playwright-spec-doc-reporter/reports/latest/)**, built by CI from the SauceDemo example on every push.

![Dashboard](https://raw.githubusercontent.com/pnakhat/playwright-spec-doc-reporter/main/docs/screenshots/dashboard.png)

## Why this reporter

Playwright's built-in HTML report is made for the engineer debugging a run. This one is also made for the people around them:

- **Product owners and testers** read the Docs tab as a specification: every feature, scenario and behaviour, with what passed and what failed. Pick features, scenarios, tags or only passing tests from a searchable tree, then export a polished HTML guide (with step screenshots), Markdown or PDF.
- **QA leads** get results in Jira/Xray, manual test results merged into the same report, spec-to-test traceability, and **Behaviour Diff**: what each pull request changed in what the product does, for a product owner to approve.
- **Engineers** get AI root cause and a suggested fix for each failure, inline API request/response, flakiness history and locator-fix suggestions.

It works with **no setup in your tests**: install it and you get the full report, and the Docs tab already reads as a specification (`test.describe` → feature, test → scenario, `test.step` → behaviour). Annotations add descriptions and wording for stakeholders.

### Compared with Playwright's built-in HTML reporter

You can keep both: add this reporter next to `html` in the `reporter` array.

| | Built-in `html` reporter | playwright-spec-doc-reporter |
|---|:---:|:---:|
| Screenshots, videos, traces, steps | ✅ | ✅ |
| Living documentation view (feature → scenario → behaviour) | — | ✅ |
| Behaviour Diff: what a PR changed in product behaviour, with before/after screenshots and approval | — | ✅ |
| Export as HTML guide, Markdown or PDF for non-engineers | — | ✅ |
| AI root cause and suggested fix per failure | — | ✅ |
| Inline API request/response | — | ✅ |
| Pass-rate trends and per-test flakiness score | — | ✅ |
| Jira comments, bug creation and Xray JUnit | — | ✅ |
| Cucumber / playwright-bdd enrichment, manual test merge | — | ✅ |
| CTRF and JUnit output, PR comment, MCP server for AI agents | — | ✅ |
| Self-contained static folder, no server or extra CLI needed | ✅ | ✅ |

## Quick start

```bash
npm install -D playwright-spec-doc-reporter
npx playwright-spec-doc-reporter init
npx playwright test
```

Open `spec-doc-report/index.html`. That is the whole setup: no changes to your tests. The report is a static page, so you can upload it as a CI artifact or host it on any static site.

`init` adds the reporter to your Playwright config. To do it by hand:

```ts
// playwright.config.ts
import { defineConfig } from "@playwright/test";

export default defineConfig({
  reporter: [["list"], ["playwright-spec-doc-reporter"]],
});
```

Requires Node.js 18+ and `@playwright/test` 1.44+.

## Behaviour Diff: review what a pull request changes in the product

Turn on `behaviourDiff` and every run is compared with a baseline (your main branch, an approved baseline you commit, or the previous run). The **Changes** tab and the PR comment show, in plain English:

- scenarios that are **new**, **removed** (with a warning that nothing tests that behaviour any more), **renamed**, newly **broken** or **fixed**
- steps that were **added**, **removed** or **reworded**
- screenshots that **look different**, before and after, with the changed area highlighted. No baseline images to maintain: it compares the screenshots your tests already take.

A product owner approves the change set from the report or with `npx playwright-spec-doc-reporter approve --by "Name"`, and CI can fail until they do (`failOn: ["removed", "broken"]`).

```ts
["playwright-spec-doc-reporter", { behaviourDiff: { enabled: true } }]
```

![Behaviour Diff: before and after](https://raw.githubusercontent.com/pnakhat/playwright-spec-doc-reporter/main/docs/screenshots/behaviour-diff-visual.png)

[Behaviour Diff guide](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/docs/behaviour-diff.md) · [Live demo →](https://pnakhat.github.io/playwright-spec-doc-reporter/reports/latest/#/changes)

## Turn tests into documentation (optional)

Without annotations the Docs tab uses your `test.describe` titles as features, test titles as scenarios and `test.step` titles as behaviours. To write it for stakeholders, add three calls:

```ts
import { test, expect } from "@playwright/test";
import { addFeature, addScenario, addBehaviour } from "playwright-spec-doc-reporter/annotations";

test.beforeEach(() => addFeature("Login", "As a customer I want to sign in to see my orders"));

test("standard user can log in", async ({ page }) => {
  addScenario("Valid credentials take the user to their dashboard");

  addBehaviour("User submits valid credentials");
  await page.goto("/login");
  await page.fill("#email", "user@example.com");
  await page.click("button[type=submit]");

  addBehaviour("User lands on the dashboard");
  await expect(page).toHaveURL("/dashboard");
});
```

See [annotations](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/docs/annotations.md) for API request/response capture and the exportable Docs tab.

## Configuration

Every option is optional. Pass them as the second element of the reporter tuple:

```ts
reporter: [
  ["list"],
  ["playwright-spec-doc-reporter", {
    reportTitle: "Checkout E2E",
    ai: {
      enabled: true,
      provider: "anthropic",
      model: "claude-sonnet-5-5",
      apiKey: process.env.ANTHROPIC_API_KEY,
    },
  }],
],
```

The full option list is in the [configuration reference](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/docs/configuration.md).

## Output

| File | Contents |
|------|----------|
| `index.html` | The interactive report |
| `results.json` | Normalized results for scripts and dashboards |
| `ctrf.json` | Results in [CTRF](https://ctrf.io) format |
| `junit.xml` | JUnit XML for CI and test managers; tests tagged `@PROJ-123` carry an Xray `requirements` property |
| `spec-doc-data/` | Copies of screenshots, videos and traces, so the folder works on its own |
| `spec-doc-history.json` | Run history for trend charts (keep it between CI runs) |
| `healing.json` | Playwright Healer changes found in `git diff` |
| `pr-comment.md` | PR comment Markdown (when `prComment.enabled`) |
| `traceability.json` | Spec-to-test map (when `specs/` exists) |
| `behaviour-snapshot.json` / `behaviour-diff.json` | Behaviour snapshot of the run and the comparison with the baseline (when `behaviourDiff.enabled`) |
| `glossy-bugs.json` | Jira bugs already raised, used for deduplication; keep it between runs |

Locator-fix suggestions are written only where you set `healing.exportPath` (JSON) and `healing.exportMarkdownPath` (Markdown).

## Features

| Feature | What it does | Docs |
|---------|--------------|------|
| **Spec-style report** | Filter by status, type (UI / API) and tag, search, and drill into failures; BDD view; dark, dark-glossy and light themes | [Annotations](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/docs/annotations.md) |
| **API traffic** | Request/response JSON shown inline in each test | [Annotations](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/docs/annotations.md#inline-api-request--response) |
| **AI failure analysis** | Root cause and suggested fix for each failure via OpenAI, Anthropic, Azure or a custom provider | [AI analysis](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/docs/ai-analysis.md) |
| **CI integration** | GitHub job summary, PR comment markdown, sharded-run merging | [CI](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/docs/ci.md) |
| **History & flakiness** | Pass-rate and duration trends, per-test stability score | [History](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/docs/history.md) |
| **Healing** | Locator-fix suggestions, Playwright Healer detection, optional auto-fix PRs | [Configuration](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/docs/configuration.md) |
| **Traceability** | Maps Playwright Agent `specs/*.md` files to their tests | [Traceability](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/docs/traceability.md) |
| **Cucumber** | Enriches playwright-bdd tests; merges `@cucumber/cucumber` JSON reports | [Cucumber](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/docs/cucumber.md) |
| **Manual tests** | Merges manually executed results into the same report | [Manual tests](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/docs/manual-tests.md) |
| **Jira** | Posts results as issue comments; raises bugs for failures | [Jira](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/docs/jira.md) |
| **Behaviour Diff** | Compares the run with a baseline: new, removed, renamed, broken scenarios, reworded steps and changed screenshots; PO approval and an optional CI gate | [Behaviour Diff](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/docs/behaviour-diff.md) |
| **MCP server** | Exposes report data to AI agents such as Claude Code | [MCP](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/docs/mcp.md) |

## CI in one step

On GitHub Actions the reporter adds a pass/fail summary to the job page automatically. To publish the full report as well:

```yaml
- run: npx playwright test
- uses: actions/upload-artifact@v4
  if: always()
  with:
    name: spec-doc-report
    path: spec-doc-report/
```

Screenshots, videos and traces are copied into `spec-doc-report/spec-doc-data/`, so the folder works on its own: upload it, host it or zip it. Traces open in the Playwright Trace Viewer when the report is served over http(s); opened from disk, each trace shows its `npx playwright show-trace` command.

For sharded runs, PR comments and keeping history between runs, see [CI integration](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/docs/ci.md) and [history](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/docs/history.md).

## Examples

Runnable projects live in [`examples/`](https://github.com/pnakhat/playwright-spec-doc-reporter/tree/main/examples/). Good starting points: `basic-demo` (plain Playwright), `playwright-bdd-demo` (Gherkin) and `js-es6-demo` (UI and API tests; source of the live report).

## Support the project

If this reporter saves you time, a ⭐ on [GitHub](https://github.com/pnakhat/playwright-spec-doc-reporter) helps other Playwright users find it. Questions, ideas and show-and-tell are welcome in [Discussions](https://github.com/pnakhat/playwright-spec-doc-reporter/discussions); bugs go in [Issues](https://github.com/pnakhat/playwright-spec-doc-reporter/issues).

## License

[MIT](https://github.com/pnakhat/playwright-spec-doc-reporter/blob/main/LICENSE). Built by [Pankaj Nakhat](https://pnakhat.com/).
