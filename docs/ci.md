# CI integration

Job summaries, PR comments, sharded runs and CTRF output.

![CI integration](screenshots/pr-comment.png)

## CI: job summary, sharding, CTRF

**GitHub Actions job summary** — when `GITHUB_STEP_SUMMARY` is set, the pass/fail table and failed tests are appended to the job summary automatically. Disable with `githubSummary: false`.

**Sharded runs** — shard with Playwright's blob reporter, then merge into one spec-doc report:

```yaml
# each shard job
- run: npx playwright test --shard=${{ matrix.shard }}/${{ strategy.job-total }} --reporter=blob
- uses: actions/upload-artifact@v4
  with: { name: blob-${{ matrix.shard }}, path: blob-report }

# merge job (after downloading all blob-* artifacts into all-blob-reports/)
- run: npx playwright merge-reports --config merge.config.ts ./all-blob-reports
```

Create `merge.config.ts` in the merge job's working directory:

```ts
import { defineConfig } from "@playwright/test";

export default defineConfig({
  reporter: [
    ["playwright-spec-doc-reporter", { outputDir: "merged-spec-doc-report" }],
  ],
});
```

Put any other reporter options, such as `ai` or `jira`, in the same options object.
A bare `--reporter` argument selects the reporter with its defaults.
Publish the configured output directory, `merged-spec-doc-report/` in this
example. It also contains the copied screenshots, videos and traces under
`spec-doc-data/`.

**CTRF** — `spec-doc-report/ctrf.json` follows the [Common Test Report Format](https://ctrf.io), so CTRF tools (PR comments, Slack, dashboards) can read it directly.

**JUnit / Xray** — `spec-doc-report/junit.xml` is standard JUnit XML (GitLab test reports, Jenkins, Azure DevOps, Zephyr, TestRail). Import it into Xray with the JUnit endpoint; a test tagged `@PROJ-123` gets `<property name="requirements" value="PROJ-123"/>`, so Xray links its result to that issue:

```bash
curl -H "Authorization: Bearer $XRAY_TOKEN" -H "Content-Type: text/xml" \
  --data @spec-doc-report/junit.xml \
  "https://xray.cloud.getxray.app/api/v2/import/execution/junit?projectKey=PROJ"
```


## Behaviour changes in the PR

With `behaviourDiff` enabled, the PR comment and job summary also list what the pull request changed in the product's behaviour compared with main, and CI can wait for a product owner's approval. See [Behaviour Diff](behaviour-diff.md#compare-a-pull-request-with-main-in-ci) for the workflow.

## PR Comment Mode

Instead of downloading a report artifact, engineers reviewing a PR get test results inline — right where they're already looking.

Enable it in `playwright.config`:

```ts
prComment: {
  enabled: true,
  artifactUrl: process.env.REPORT_ARTIFACT_URL,  // link to the uploaded HTML report
  maxFailures: 10,
}
```

This writes `spec-doc-report/pr-comment.md` after each run. Add the workflow step below to post it on the pull request, so engineers see test results without leaving GitHub or Azure DevOps:

![PR Comment](screenshots/pr-comment.png)

The comment includes:
- Pass / fail / skip counts and total duration
- Every failed test with its error message
- AI analysis summary with confidence score
- Direct links to the full HTML report and live report

### Posting the comment on GitHub

```yaml
- name: Upload report
  if: always()
  uses: actions/upload-artifact@v4
  with:
    name: test-report
    path: spec-doc-report/

- name: Post PR comment
  if: always() && github.event_name == 'pull_request'
  uses: marocchino/sticky-pull-request-comment@v2
  with:
    path: spec-doc-report/pr-comment.md
```

Set `REPORT_ARTIFACT_URL` to point reviewers at the full report:

```yaml
- name: Run tests
  run: npx playwright test
  env:
    REPORT_ARTIFACT_URL: https://github.com/${{ github.repository }}/actions/runs/${{ github.run_id }}
```

### Posting on Azure DevOps

```yaml
- task: PowerShell@2
  displayName: Post PR comment
  condition: always()
  inputs:
    targetType: inline
    script: |
      $comment = Get-Content spec-doc-report/pr-comment.md -Raw
      $body = @{ content = $comment; parentCommentId = 0; commentType = 1 } | ConvertTo-Json
      $url = "$env:SYSTEM_TEAMFOUNDATIONCOLLECTIONURI$env:SYSTEM_TEAMPROJECTID/_apis/git/repositories/$(Build.Repository.ID)/pullRequests/$(System.PullRequest.PullRequestId)/threads?api-version=7.1"
      Invoke-RestMethod -Uri $url -Method Post -Headers @{ Authorization = "Bearer $env:SYSTEM_ACCESSTOKEN" } -Body $body -ContentType "application/json"
  env:
    SYSTEM_ACCESSTOKEN: $(System.AccessToken)
```

### Branch and run detection

Branch name, commit SHA, and run number are automatically detected from CI environment variables (`GITHUB_REF_NAME`, `GITHUB_SHA`, `GITHUB_RUN_NUMBER`, and Azure DevOps equivalents). No manual configuration needed in most setups.
