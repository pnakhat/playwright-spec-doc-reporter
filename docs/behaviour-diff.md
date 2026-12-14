# Behaviour Diff

Behaviour Diff compares this run's living documentation with a baseline (your main branch, an
approved baseline you commit, or the previous run). It shows **what changed in what the product
does**, in plain English with before and after screenshots:

- scenarios that are **new**, **removed** (with a warning that nothing covers that behaviour any more), **renamed** or **moved** to another feature
- scenarios that are newly **broken**, **fixed**, **skipped** or no longer skipped
- behaviours (steps) that were **added**, **removed** or **reworded**, and ones **not reached** because the test now fails earlier
- screenshots that **look different**, with the changed area highlighted
- changed descriptions and tags

The report gets a **Changes** tab, the PR comment and GitHub job summary get a "Behaviour changes"
section, and a product owner can **approve** the change set. Optionally, CI fails until they do.

![Changes tab](screenshots/behaviour-diff.png)

[See it in the live demo report →](https://pnakhat.github.io/playwright-spec-doc-reporter/reports/latest/#/changes)

## Turn it on

```ts
// playwright.config.ts
reporter: [
  ["list"],
  ["playwright-spec-doc-reporter", {
    behaviourDiff: { enabled: true },
  }],
],
```

The first run has nothing to compare with and becomes the baseline. Each later run compares with
the baseline it finds, in this order:

| Order | Baseline | When to use it |
|---|---|---|
| 1 | `behaviourDiff.baseline: "<path>"` | A report folder (or a `behaviour-snapshot.json` file), e.g. main's report downloaded in CI |
| 2 | `$SPEC_DOC_BASELINE` | The same, set from CI without changing the config |
| 3 | `spec-doc-baseline/` in the project | An approved baseline committed to the repository (see below) |
| 4 | The previous run in the same output folder | Local work: what did my change just do? |

Set `baseline: "previous"` to always use the previous run.

## How it works

Every run writes `behaviour-snapshot.json` next to the report: each scenario's feature, title,
description, tags, outcome and behaviours, plus a fingerprint of each screenshot. The fingerprint
is a 32×32 grid of brightness values, so small rendering noise averages out but a real layout,
text or colour change does not. The screenshots are matched to the step (`test.step()`) they were
taken in.

Two snapshots are compared like this:

- **Scenarios** match by their full title path (project › file › describe › title). A scenario that
  disappears and a new one in the same file and project with mostly the same behaviours are reported
  as a **rename**.
- **Behaviours** are compared as an ordered list. A removed step and an added step with similar
  wording are reported as **reworded**.
- **Screenshots** are compared per behaviour. A change counts when more than `screenshotThreshold` of
  the grid (default 2%) changed. Screenshots of a scenario whose outcome flipped are not compared: the
  outcome is the headline. Images that cannot be decoded (e.g. JPEG) are compared by file hash.
- **Partial runs** are not mistaken for removals. A baseline scenario counts as removed only if its
  file was part of this run (or the file is gone) and its project ran. With `--grep`, `--last-failed`,
  `--only-changed` or `file:line`, missing scenarios count as **not run**.

Each change has an impact level. **High**: removed, broken, now skipped, or new and failing.
**Medium**: new, renamed, behaviours changed, moved. **Low**: looks different, fixed, description or tags.

Screenshots are read by a small built-in PNG decoder: no extra dependencies, and nothing is uploaded anywhere.

## Compare a pull request with main in CI

Download main's report and point the reporter at it:

```yaml
# .github/workflows/e2e.yml (pull_request job)
- uses: dawidd6/action-download-artifact@v6   # for example; any step that fetches main's last report
  with:
    workflow: e2e.yml
    branch: main
    name: spec-doc-report
    path: baseline-report
  continue-on-error: true                     # first run on main: no baseline yet

- run: npx playwright test
  env:
    SPEC_DOC_BASELINE: baseline-report

- uses: actions/upload-artifact@v4
  if: always()
  with:
    name: spec-doc-report
    path: spec-doc-report/
```

Turn on `prComment` (see [CI integration](ci.md)) and the comment gets a section like this:

> ### 🔀 Behaviour changes
>
> Compared with `baseline-report` (main @ 3f2a91c0): 💥 1 broken · 🗑️ 1 removed · 🆕 1 new · 🔀 2 behaviour edit(s) · 🖼️ 1 visual change(s)
>
> ⏳ **Awaiting review**
>
> **Checkout**
> - **guest can pay with PayPal** — 🗑️ Removed
>   - ⚠️ No test covers this behaviour any more
> - **customer can sign in** — 🔀 Behaviours changed · 🖼️ Looks different
>   - ➕ Customer sees a welcome message
>   - 🖼️ “Customer sees their orders”: 3% of the screen changed

With sharded runs, run the diff after merging the reports:

```bash
npx playwright merge-reports --reporter playwright-spec-doc-reporter ./all-blob-reports
npx playwright-spec-doc-reporter diff baseline-report --markdown behaviour-changes.md
```

## Approve changes

A change set has a short hash (the `diffHash` in `behaviour-diff.json`). The hash covers *what*
changed, not pixel ratios, so re-running the same change gives the same hash. Approvals are kept in
`spec-doc-approvals.json` in the project. Commit it with the pull request.

- **In the report:** the Changes tab has an **Approve changes** form. It produces the CLI command and
  the JSON entry to add, and a download of the file. The report is a static page, so it cannot write
  to your repository itself.
- **From the command line:**

```bash
npx playwright-spec-doc-reporter approve --by "Jane Smith" --note "New MFA step is expected"
# or, without the report locally (e.g. a product owner reading the PR comment):
npx playwright-spec-doc-reporter approve --by "Jane Smith" --hash 0c702e114c0a2180
```

Once approved, the report and PR comment show who approved it and when.

### Fail CI until changes are approved

```ts
behaviourDiff: { enabled: true, failOn: ["removed", "broken"] }
```

A run that passed is marked failed when it has unapproved changes of those kinds. `"any"` fails on
every change. The console prints the approve command with the hash.

## Commit an approved baseline

Instead of downloading main's report, you can keep the approved behaviour in the repository, the
same way snapshot tests keep their snapshots:

```bash
npx playwright test
npx playwright-spec-doc-reporter baseline save --by "Jane Smith"   # writes spec-doc-baseline/
git add spec-doc-baseline && git commit -m "Approve behaviour baseline"
```

`approve --update-baseline` approves the current change set and saves the report as the new baseline
in one step. The baseline keeps the snapshot and the screenshots, so the Changes tab can show "before"
images.

## Options

```ts
behaviourDiff?: {
  /** Turn Behaviour Diff on. Default: false */
  enabled: boolean;
  /** Report folder or snapshot file to compare with, or "previous". Default: see the order above. */
  baseline?: string;
  /** Folder used by `baseline save` and found automatically. Default: "spec-doc-baseline" */
  baselineDir?: string;
  /** Approvals file, relative to the project root. Default: "spec-doc-approvals.json" */
  approvalsFile?: string;
  /** Share of a screenshot (0–1) that must change to count. Default: 0.02 */
  screenshotThreshold?: number;
  /** Compare screenshots at all. Default: true */
  compareScreenshots?: boolean;
  /** Fail the run on unapproved changes of these kinds ("any" for all). Default: [] */
  failOn?: Array<"added" | "removed" | "renamed" | "broken" | "fixed" | "skipped" | "unskipped"
    | "behaviours" | "visual" | "described" | "tags" | "moved" | "any">;
  /** Maximum scenarios listed in the PR comment. Default: 20 */
  maxInComment?: number;
};
```

## CLI

```text
playwright-spec-doc-reporter diff <baseline> [report]   Compare a report folder with a baseline; writes
                                                         behaviour-diff.json and updates the Changes tab
    --fail-on <kinds>   --markdown <file>   --approvals <file>   --threshold <0-1>

playwright-spec-doc-reporter baseline save               Save a report as the approved baseline
    --from <dir>   --to <dir>   --by <name>

playwright-spec-doc-reporter approve --by <name>         Approve the current change set
    --hash <hash>   --note <text>   --report <dir>   --approvals <file>   --update-baseline [dir]
```

## Files

| File | Contents |
|---|---|
| `spec-doc-report/behaviour-snapshot.json` | This run's behaviour snapshot (what the next run compares with) |
| `spec-doc-report/behaviour-diff.json` | The comparison: changes, summary, hash, approval, gate status |
| `spec-doc-report/spec-doc-data/baseline/` | Baseline screenshots for changed images, so the report works on its own |
| `spec-doc-report/.spec-doc-previous/` | The previous run's snapshot and screenshots (for `baseline: "previous"`) |
| `spec-doc-baseline/` | A committed baseline (`baseline save`) |
| `spec-doc-approvals.json` | Approved change sets |

For AI agents, the [MCP server](mcp.md) has a `get_behaviour_diff` tool. From code, use
`buildBehaviourSnapshot`, `diffSnapshots` and `compareWithBaseline` from the package.

## Tips

- Name your steps with `test.step()` (or `addBehaviour()`): the diff then reads as product behaviour,
  not as raw Playwright actions.
- Use `screenshot: "on"` (or take screenshots inside steps) to get visual comparison.
- Keep dynamic values (dates, random emails) out of step titles, or every run will look reworded.
