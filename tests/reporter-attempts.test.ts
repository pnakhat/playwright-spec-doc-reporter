import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import type { FullResult, TestCase, TestResult } from "@playwright/test/reporter";
import { GlossyPlaywrightReporter } from "../src/reporter/glossyReporter.js";
import type { NormalizedTestResult } from "../src/types/index.js";

// ─── Fakes: only the TestCase/TestResult fields the reporter reads ───

function fakeTest(title: string, expectedStatus: TestCase["expectedStatus"] = "passed"): TestCase {
  return {
    title,
    expectedStatus,
    tags: [],
    annotations: [],
    location: { file: path.join(process.cwd(), "tests/example.spec.ts"), line: 3, column: 1 },
    titlePath: () => ["", "chromium", "example.spec.ts", title],
    parent: { title: "example.spec.ts", project: () => ({ name: "chromium" }) },
  } as unknown as TestCase;
}

function fakeResult(status: TestResult["status"], retry: number, attachmentPath?: string): TestResult {
  return {
    status,
    retry,
    duration: 100 + retry,
    workerIndex: 0,
    startTime: new Date("2026-01-01T00:00:00Z"),
    error: status === "failed" ? { message: `boom on try ${retry}` } : undefined,
    attachments: attachmentPath ? [{ name: "screenshot", contentType: "image/png", path: attachmentPath }] : [],
    annotations: [],
    steps: [],
    stdout: [],
    stderr: [],
  } as unknown as TestResult;
}

function collected(reporter: GlossyPlaywrightReporter): NormalizedTestResult[] {
  return [...(reporter as unknown as { tests: Map<string, NormalizedTestResult> }).tests.values()];
}

describe("reporter: retries, test.fail() and attachments", () => {
  let outputDir: string;
  let reporter: GlossyPlaywrightReporter;

  beforeEach(() => {
    outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "spec-doc-"));
    reporter = new GlossyPlaywrightReporter({ outputDir, cucumber: { enhancePlaywrightBdd: false } });
  });

  it("keeps one entry per test: the final attempt, with earlier attempts listed", () => {
    const test = fakeTest("checkout");
    reporter.onTestEnd(test, fakeResult("failed", 0));
    reporter.onTestEnd(test, fakeResult("passed", 1));

    const [entry, ...rest] = collected(reporter);
    expect(rest).toHaveLength(0);
    expect(entry).toMatchObject({ status: "passed", flaky: true, retryIndex: 1 });
    expect(entry.attempts).toEqual([{ retry: 0, status: "failed", durationMs: 100, errorMessage: "boom on try 0" }]);
  });

  it("treats a failing test.fail() as passed, and a passing one as failed", () => {
    reporter.onTestEnd(fakeTest("known bug", "failed"), fakeResult("failed", 0));
    reporter.onTestEnd(fakeTest("bug fixed", "failed"), fakeResult("passed", 0));

    const byTitle = Object.fromEntries(collected(reporter).map((t) => [t.title, t]));
    expect(byTitle["known bug"].status).toBe("passed");
    expect(byTitle["bug fixed"]).toMatchObject({ status: "failed", errorMessage: "Expected to fail (test.fail()), but passed." });
  });

  it("copies attachments into the report folder and keeps every attempt's files", () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "test-results-"));
    const first = path.join(outside, "try0.png");
    const second = path.join(outside, "try1.png");
    fs.writeFileSync(first, "png-0");
    fs.writeFileSync(second, "png-1");

    const test = fakeTest("with screenshot");
    reporter.onTestEnd(test, fakeResult("failed", 0, first));
    reporter.onTestEnd(test, fakeResult("passed", 1, second));

    const [entry] = collected(reporter);
    expect(entry.artifacts.screenshots).toHaveLength(2);
    for (const shot of entry.artifacts.screenshots) {
      expect(shot).toMatch(/^spec-doc-data\/[0-9a-f]{20}\.png$/);
      expect(fs.existsSync(path.join(outputDir, shot))).toBe(true);
    }
    expect(fs.readFileSync(path.join(outputDir, entry.artifacts.screenshots[0]), "utf8")).toBe("png-0");
  });

  it("writes an index.html whose scripts compile, plus junit.xml, with secrets masked", async () => {
    const result = fakeResult("failed", 0);
    (result as unknown as { stdout: string[] }).stdout = ["token=supersecretvalue\n"];
    reporter.onTestEnd(fakeTest("leaky"), result);
    await reporter.onEnd({ status: "failed" } as FullResult);

    const html = fs.readFileSync(path.join(outputDir, "index.html"), "utf8");
    const scripts = [...html.matchAll(/<script(?![^>]*\b(?:src|type)=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    expect(scripts.length).toBeGreaterThan(0);
    for (const code of scripts) expect(() => new vm.Script(code)).not.toThrow();
    expect(html).not.toContain("supersecretvalue");
    expect(fs.readFileSync(path.join(outputDir, "junit.xml"), "utf8")).toContain('<failure message="boom on try 0"');
  });
});

describe("reporter: Jira auto-bug creation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([
    {
      scenario: "uses the configured URL first",
      baseUrl: "https://config.atlassian.net",
      envUrl: "https://env.atlassian.net",
      expectedRequests: ["https://config.atlassian.net/rest/api/3/issue"],
    },
    {
      scenario: "uses the environment URL as a fallback",
      baseUrl: undefined,
      envUrl: "https://env.atlassian.net/",
      expectedRequests: ["https://env.atlassian.net/rest/api/3/issue"],
    },
    {
      scenario: "skips creation when neither URL is set",
      baseUrl: undefined,
      envUrl: undefined,
      expectedRequests: [],
    },
    {
      scenario: "skips creation when the environment URL contains credentials",
      baseUrl: undefined,
      envUrl: "https://jira-user:jira-password@env.atlassian.net",
      expectedRequests: [],
    },
  ])("$scenario", async ({ baseUrl, envUrl, expectedRequests }) => {
    vi.stubEnv("JIRA_BASE_URL", envUrl);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ key: "QA-1" }) });
    vi.stubGlobal("fetch", fetchMock);
    const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "spec-doc-"));
    const reporter = new GlossyPlaywrightReporter({
      outputDir,
      cucumber: { enhancePlaywrightBdd: false },
      jira: {
        enabled: false,
        baseUrl,
        email: "test@example.com",
        apiToken: "test-token",
        autoBugs: {
          enabled: true,
          projectKey: "QA",
          onlyForAIAnalyzed: false,
          deduplicateByTestName: false,
        },
      },
    });
    reporter.onTestEnd(fakeTest("checkout"), fakeResult("failed", 0));
    await reporter.onEnd({ status: "failed" } as FullResult);

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(expectedRequests);
  });
});
