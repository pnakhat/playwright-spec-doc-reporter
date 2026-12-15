/**
 * Jira test-results integration.
 *
 * How it works:
 *  1. After a Playwright run, scan all test results for tags matching a Jira
 *     issue-key pattern (e.g. @SCRUM-1, @PROJ-42).
 *  2. Group matching tests by issue key.
 *  3. Post one consolidated comment per issue key containing the results of
 *     every test that references it.
 *  4. For UI tests that carry glossy:request / glossy:response annotations,
 *     the API traffic is appended to the comment (when includeApiTraffic is
 *     enabled, which is the default).
 *  5. When includeScreenshots is true, screenshots from test.artifacts.screenshots
 *     are uploaded as Jira attachments and embedded inline in the comment.
 *  6. When commentOnStatusChange is true, only tests whose status differs from
 *     the previous run are commented on (read from spec-doc-history.json).
 */
import { historyKeyFor } from "../utils/rootCauseTrends.js";
import fs from "node:fs";
import path from "node:path";
import type { GlossyReporterConfig, HistoryData, JiraConfig, NormalizedTestResult } from "../types/index.js";
import { buildJiraCommentAdf, type ScreenshotAttachment } from "./commentBuilder.js";
import { JiraClient } from "./jiraClient.js";

export { createJiraBugs } from "./bugCreator.js";

/** Matches tags like @SCRUM-1, @PROJ-123, @ABC-9999 */
const ISSUE_KEY_RE = /^@?([A-Z][A-Z0-9]+-\d+)$/;

/**
 * Load the previous run's test statuses from spec-doc-history.json.
 * Returns a map of "file::title" → status, or an empty map if no history exists.
 * Note: by the time Jira runs, generateReport has already appended the current
 * run, so the previous run is the second-to-last entry.
 */
function loadPreviousStatuses(outputDir: string): Map<string, string> {
  const filePath = path.join(outputDir, "spec-doc-history.json");
  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    const history = JSON.parse(raw) as HistoryData;
    if (!Array.isArray(history.runs) || history.runs.length < 2) return new Map();
    const prevRun = history.runs[history.runs.length - 2];
    return new Map(prevRun.testSnapshots.map(s => [s.key, s.status]));
  } catch {
    return new Map();
  }
}

export interface JiraRunMeta {
  branch?: string;
  commit?: string;
  runNumber?: string;
}

function resolveRunMeta(): JiraRunMeta {
  return {
    branch:
      process.env.GITHUB_HEAD_REF ??
      process.env.GITHUB_REF_NAME ??
      process.env.GIT_BRANCH ??
      process.env.CI_COMMIT_BRANCH ??
      process.env.BRANCH_NAME ??
      undefined,
    commit: (
      process.env.GITHUB_SHA ??
      process.env.GIT_COMMIT ??
      process.env.CI_COMMIT_SHA
    )?.slice(0, 8) ?? undefined,
    runNumber:
      process.env.GITHUB_RUN_NUMBER ??
      process.env.CI_PIPELINE_IID ??
      undefined,
  };
}

/** Extract Jira issue keys from a test's tags array. */
export function extractIssueKeys(tags: string[]): string[] {
  const keys: string[] = [];
  for (const tag of tags) {
    const m = tag.match(ISSUE_KEY_RE);
    if (m) keys.push(m[1]);
  }
  return keys;
}

/** Returns true if this test result should be commented on per the config. */
function shouldComment(status: string, cfg: JiraConfig): boolean {
  if (status === "passed"  && (cfg.commentOnPass  ?? true))  return true;
  if ((status === "failed" || status === "timedOut") && (cfg.commentOnFail  ?? true))  return true;
  if (status === "skipped" && (cfg.commentOnSkip  ?? false)) return true;
  return false;
}

function parseJiraUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

export function resolveJiraBaseUrl(baseUrl?: string): string | undefined {
  const envBaseUrl = process.env.JIRA_BASE_URL;
  if (baseUrl || !envBaseUrl) return baseUrl;

  const url = parseJiraUrl(envBaseUrl);
  if (!url || url.username || url.password) return undefined;

  const isLocalHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !isLocalHttp) return undefined;

  url.search = "";
  url.hash = "";
  return url.href;
}

/**
 * Main entry point.  Call this at the end of a Playwright run to post
 * Jira comments for all tests tagged with a Jira issue key.
 */
export async function postJiraTestResults(
  tests: NormalizedTestResult[],
  config: GlossyReporterConfig
): Promise<void> {
  const cfg = config.jira;
  if (!cfg?.enabled) return;

  const email     = cfg.email     ?? process.env.JIRA_EMAIL     ?? "";
  const apiToken  = cfg.apiToken  ?? process.env.JIRA_API_TOKEN ?? "";

  if (!email || !apiToken) {
    console.warn("[glossy-reporter] Jira integration enabled but JIRA_EMAIL / JIRA_API_TOKEN are not set.");
    return;
  }

  const baseUrl = resolveJiraBaseUrl(cfg.baseUrl);
  if (baseUrl === undefined) {
    console.warn("[glossy-reporter] Jira integration enabled but jira.baseUrl / JIRA_BASE_URL is not set or invalid.");
    return;
  }

  const client = new JiraClient({ baseUrl, email, apiToken });
  const includeApiTraffic = cfg.includeApiTraffic ?? true;
  const includeScreenshots = cfg.includeScreenshots ?? true;
  const cooldownMs = cfg.commentCooldownMs ?? 0;
  const outputDirAbs = path.resolve(process.cwd(), config.outputDir ?? "spec-doc-report");
  const runMeta = resolveRunMeta();

  // Build previous-status lookup for commentOnStatusChange
  const prevStatuses = (cfg.commentOnStatusChange ?? false)
    ? loadPreviousStatuses(outputDirAbs)
    : new Map<string, string>();

  // Group tests by issue key, filtering by commentOnPass/Fail/Skip and status change
  const issueMap = new Map<string, NormalizedTestResult[]>();
  const historyKey = historyKeyFor(tests);
  for (const test of tests) {
    if (!shouldComment(test.status, cfg)) continue;
    if (cfg.commentOnStatusChange ?? false) {
      const prevKey = historyKey(test);
      const prev = prevStatuses.get(prevKey);
      // Skip if status unchanged; always comment if no previous data (first run)
      if (prev !== undefined && prev === test.status) continue;
    }
    for (const key of extractIssueKeys(test.tags)) {
      if (!issueMap.has(key)) issueMap.set(key, []);
      issueMap.get(key)!.push(test);
    }
  }

  if (issueMap.size === 0) return;

  const origin = parseJiraUrl(baseUrl)?.origin;
  const results = await Promise.allSettled(
    [...issueMap.entries()].map(async ([issueKey, issueTests]) => {
      // Upload screenshots for each test and build a testId → attachments map
      const screenshotsByTestId = new Map<string, ScreenshotAttachment[]>();
      if (includeScreenshots) {
        await Promise.all(issueTests.map(async (test) => {
          const uploaded: ScreenshotAttachment[] = [];
          for (const relPath of test.artifacts.screenshots) {
            const absPath = path.resolve(outputDirAbs, relPath);
            if (!fs.existsSync(absPath)) continue;
            try {
              const att = await client.uploadAttachment(issueKey, absPath);
              uploaded.push({ filename: att.filename, contentUrl: att.contentUrl });
            } catch (err) {
              console.warn(`[glossy-reporter] Screenshot upload skipped (${path.basename(absPath)}):`, err);
            }
          }
          if (uploaded.length > 0) screenshotsByTestId.set(test.id, uploaded);
        }));
      }

      // Cooldown check — skip if a comment was posted within the configured window
      if (cooldownMs > 0) {
        const ageMs = await client.lastOwnCommentAgeMs(issueKey);
        if (ageMs < cooldownMs) {
          const remaining = Math.ceil((cooldownMs - ageMs) / 60_000);
          console.log(`[glossy-reporter] Jira comment skipped for ${issueKey} — cooldown active (${remaining}m remaining)`);
          return;
        }
      }

      const adf = buildJiraCommentAdf(issueKey, issueTests, runMeta, includeApiTraffic, screenshotsByTestId);
      await client.addComment(issueKey, adf);
      console.log(`[glossy-reporter] Jira comment posted for ${issueKey}${origin ? ` on ${origin}` : ""} (${issueTests.length} test(s))`);
    })
  );

  for (const r of results) {
    if (r.status === "rejected") {
      console.error("[glossy-reporter] Jira comment failed:", r.reason);
    }
  }
}
