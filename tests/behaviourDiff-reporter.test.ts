import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import type { FullConfig, FullResult, Suite, TestCase, TestResult } from "@playwright/test/reporter";
import { GlossyPlaywrightReporter, isFilteredRun } from "../src/reporter/glossyReporter.js";
import { buildPrCommentMarkdown } from "../src/prComment/generator.js";
import { buildGlossyHtml } from "../src/generator/htmlTemplate.js";
import { getBehaviourDiffTool } from "../src/mcp/tools/get-behaviour-diff.js";
import { McpToolError } from "../src/mcp/types.js";
import { addApproval } from "../src/behaviourDiff/approvals.js";
import { DIFF_FILE } from "../src/behaviourDiff/index.js";
import type { BehaviourDiffResult } from "../src/behaviourDiff/types.js";
import type { ReportData, ReportSummary } from "../src/types/index.js";
import { screenshot } from "./helpers/pngEncoder.js";

// ─── Fakes: only the fields the reporter reads ────────────────────────────────

function fakeTest(title: string, line: number): TestCase {
  return {
    title,
    expectedStatus: "passed",
    tags: [],
    annotations: [],
    location: { file: path.join(process.cwd(), "tests/shop.spec.ts"), line, column: 1 },
    titlePath: () => ["", "chromium", "shop.spec.ts", "Shop", title],
    parent: { title: "Shop", project: () => ({ name: "chromium" }) },
  } as unknown as TestCase;
}

function fakeResult(status: TestResult["status"], steps: string[], shot?: string): TestResult {
  return {
    status,
    retry: 0,
    duration: 10,
    workerIndex: 0,
    startTime: new Date("2026-01-01T00:00:00Z"),
    error: status === "failed" ? { message: "boom" } : undefined,
    attachments: shot ? [{ name: "screenshot", contentType: "image/png", path: shot }] : [],
    annotations: [],
    steps: steps.map(title => ({ title, category: "test.step", duration: 1, attachments: [], steps: [], startTime: new Date() })),
    stdout: [],
    stderr: [],
  } as unknown as TestResult;
}

const fakeSuite = { title: "", allTests: () => [] } as unknown as Suite;

async function run(
  outputDir: string,
  projectRoot: string,
  tests: Array<[string, TestResult["status"], string[], string?]>,
  config: Record<string, unknown> = {},
): Promise<{ status?: string } | void> {
  const reporter = new GlossyPlaywrightReporter({
    outputDir,
    cucumber: { enhancePlaywrightBdd: false },
    githubSummary: false,
    prComment: { enabled: true },
    behaviourDiff: { enabled: true, ...config },
  });
  reporter.onBegin({ configFile: path.join(projectRoot, "playwright.config.ts"), rootDir: projectRoot, workers: 1 } as unknown as FullConfig, fakeSuite);
  tests.forEach(([title, status, steps, shot], i) => reporter.onTestEnd(fakeTest(title, i + 1), fakeResult(status, steps, shot)));
  return reporter.onEnd({ status: tests.some(t => t[1] === "failed") ? "failed" : "passed" } as FullResult);
}

describe("reporter: Behaviour Diff", () => {
  let root: string;
  let outputDir: string;
  let shots: string;
  const argv = process.argv;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "bd-project-"));
    outputDir = path.join(root, "spec-doc-report");
    shots = fs.mkdtempSync(path.join(os.tmpdir(), "bd-shots-"));
    process.argv = ["node", "playwright", "test"];
  });
  afterEach(() => { process.argv = argv; });

  it("makes the first run the baseline, then compares the next run with it", async () => {
    const blue = path.join(shots, "blue.png");
    fs.writeFileSync(blue, screenshot(64, 64, { x: 0, y: 0, w: 32, h: 32, rgb: [37, 99, 235] }));
    expect(await run(outputDir, root, [
      ["customer signs in", "passed", ["Opens the page", "Sees orders"], blue],
      ["guest pays with PayPal", "passed", ["Opens checkout", "Chooses PayPal"]],
    ])).toBeUndefined();
    const first = JSON.parse(fs.readFileSync(path.join(outputDir, DIFF_FILE), "utf-8")) as BehaviourDiffResult;
    expect(first.baseline.kind).toBe("none");

    const green = path.join(shots, "green.png");
    fs.writeFileSync(green, screenshot(64, 64, { x: 0, y: 0, w: 32, h: 32, rgb: [22, 163, 74] }));
    await run(outputDir, root, [
      ["customer signs in", "passed", ["Opens the page", "Sees a welcome message", "Sees orders"], green],
    ]);
    const second = JSON.parse(fs.readFileSync(path.join(outputDir, DIFF_FILE), "utf-8")) as BehaviourDiffResult;
    expect(second.baseline.kind).toBe("previous");
    expect(second.summary).toMatchObject({ removed: 1, behaviourChanges: 1, visualChanges: 1 });
    const signIn = second.scenarios.find(d => d.scenario === "customer signs in")!;
    expect(signIn.visualChanges[0].beforePath).toMatch(/^spec-doc-data\/baseline\//);
    expect(fs.existsSync(path.join(outputDir, signIn.visualChanges[0].beforePath!))).toBe(true);

    // The report embeds the diff; the PR comment carries the section.
    const results = JSON.parse(fs.readFileSync(path.join(outputDir, "results.json"), "utf-8")) as ReportData;
    expect(results.behaviourDiff?.diffHash).toBe(second.diffHash);
    expect(fs.readFileSync(path.join(outputDir, "pr-comment.md"), "utf-8")).toContain("### 🔀 Behaviour changes");
    const html = fs.readFileSync(path.join(outputDir, "index.html"), "utf-8");
    const scripts = [...html.matchAll(/<script(?![^>]*\b(?:src|type)=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
    for (const code of scripts) expect(() => new vm.Script(code)).not.toThrow();
    expect(html).toContain('id="navChanges"');
  });

  it("fails a passing run on unapproved changes of the configured kinds, until approved", async () => {
    await run(outputDir, root, [["a", "passed", ["x"]], ["b", "passed", ["y"]]]);
    const gated = await run(outputDir, root, [["a", "passed", ["x"]]], { failOn: ["removed"], baseline: "spec-doc-report/.spec-doc-previous" });
    expect(gated).toEqual({ status: "failed" });
    const diff = JSON.parse(fs.readFileSync(path.join(outputDir, DIFF_FILE), "utf-8")) as BehaviourDiffResult;
    expect(diff.gateFailed).toBe(true);

    // Approve and compare against the same baseline again.
    addApproval(path.join(root, "spec-doc-approvals.json"), { diffHash: diff.diffHash, approvedBy: "PO" });
    fs.cpSync(path.join(outputDir, ".spec-doc-previous"), path.join(root, "pinned"), { recursive: true });
    const approved = await run(outputDir, root, [["a", "passed", ["x"]]], { failOn: ["removed"], baseline: "pinned" });
    expect(approved).toBeUndefined();
  });

  it("does not report tests left out by a filtered run as removed", async () => {
    await run(outputDir, root, [["a", "passed", ["x"]], ["b", "passed", ["y"]]]);
    process.argv = ["node", "playwright", "test", "-g", "a"];
    await run(outputDir, root, [["a", "passed", ["x"]]], { failOn: ["removed"] });
    const diff = JSON.parse(fs.readFileSync(path.join(outputDir, DIFF_FILE), "utf-8")) as BehaviourDiffResult;
    expect(diff.summary).toMatchObject({ removed: 0, notRun: 1 });
  });

  it("does nothing when Behaviour Diff is not enabled", async () => {
    const reporter = new GlossyPlaywrightReporter({ outputDir, cucumber: { enhancePlaywrightBdd: false }, githubSummary: false });
    reporter.onBegin({ rootDir: root, workers: 1 } as unknown as FullConfig, fakeSuite);
    reporter.onTestEnd(fakeTest("a", 1), fakeResult("passed", ["x"]));
    await reporter.onEnd({ status: "passed" } as FullResult);
    expect(fs.existsSync(path.join(outputDir, DIFF_FILE))).toBe(false);
    expect(fs.readFileSync(path.join(outputDir, "index.html"), "utf-8")).toContain('id="navChanges"');
  });
});

describe("isFilteredRun", () => {
  const cfg = (grep: RegExp | RegExp[] = /.*/, grepInvert: RegExp | null = null) => ({ grep, grepInvert }) as unknown as FullConfig;
  it("detects filters in the config and on the command line", () => {
    expect(isFilteredRun(cfg(), ["node", "pw", "test"])).toBe(false);
    expect(isFilteredRun(cfg(), ["node", "pw", "test", "tests/a.spec.ts"])).toBe(false);
    expect(isFilteredRun(cfg(/login/), ["node", "pw", "test"])).toBe(true);
    expect(isFilteredRun(cfg(/.*/, /slow/), ["node", "pw", "test"])).toBe(true);
    expect(isFilteredRun(cfg(), ["node", "pw", "test", "-g", "x"])).toBe(true);
    expect(isFilteredRun(cfg(), ["node", "pw", "test", "--project=firefox"])).toBe(false);
    expect(isFilteredRun(cfg(), ["node", "pw", "test", "--last-failed"])).toBe(true);
    expect(isFilteredRun(cfg(), ["node", "pw", "test", "tests/a.spec.ts:12"])).toBe(true);
    expect(isFilteredRun(undefined, ["node", "pw"])).toBe(false);
  });
});

// ─── PR comment, HTML, MCP ────────────────────────────────────────────────────

function sampleDiff(over: Partial<BehaviourDiffResult> = {}): BehaviourDiffResult {
  return {
    schemaVersion: "1",
    generatedAt: "2026-01-01T00:00:00Z",
    baseline: { source: "main-report", kind: "configured" },
    current: { generatedAt: "2026-01-01T00:00:00Z" },
    summary: {
      totalBefore: 2, totalAfter: 2, changedScenarios: 2, unchanged: 0, notRun: 0, added: 0, removed: 0, renamed: 0,
      broken: 1, fixed: 0, skipped: 0, behaviourChanges: 0, visualChanges: 1, high: 1, medium: 0, low: 1,
    },
    scenarios: [
      { key: "k1", feature: "Checkout", scenario: "pays by card", file: "t.spec.ts", change: "changed", kinds: ["broken"], severity: "high",
        outcomeBefore: "passed", outcomeAfter: "failed", behaviourNames: ["Pays"], behaviourChanges: [], visualChanges: [], tagsAdded: [], tagsRemoved: [] },
      { key: "k2", feature: "Login", scenario: "signs in", file: "t.spec.ts", change: "changed", kinds: ["visual"], severity: "low",
        behaviourNames: ["Opens"], behaviourChanges: [], tagsAdded: [], tagsRemoved: [],
        visualChanges: [{ shotIndex: 0, afterPath: "a.png", changedRatio: 0.1, changedCells: [1, 2, 3], grid: 32, method: "fingerprint" }] },
    ],
    diffHash: "0123456789abcdef",
    approved: false,
    failOn: [],
    gateFailed: false,
    ...over,
  };
}

const summary: ReportSummary = { total: 2, passed: 1, failed: 1, skipped: 0, flaky: 0, timedOut: 0, interrupted: 0, durationMs: 10, averageDurationMs: 5 };

describe("PR comment with Behaviour Diff", () => {
  it("appends the section after the results, and leaves it out without a diff", () => {
    const md = buildPrCommentMarkdown([], summary, [], { enabled: true, artifactUrl: "https://ci/r" }, {}, sampleDiff(), { maxScenarios: 5 });
    expect(md).toContain("### 🔀 Behaviour changes");
    expect(md.indexOf("Behaviour changes")).toBeLessThan(md.indexOf("[📊 Full Report →]"));
    expect(md).toContain("https://ci/r#/changes");
    expect(buildPrCommentMarkdown([], summary, [], { enabled: true })).not.toContain("Behaviour changes");
  });
});

describe("HTML report with Behaviour Diff", () => {
  it("embeds the diff and the Changes page, with scripts that compile", () => {
    const report = { title: "R", generatedAt: "", environment: {}, summary, tests: [], trends: { schemaVersion: "1", notes: "" },
      aiEnabled: false, aiAnalyses: [], healingPayloads: [], behaviourDiff: sampleDiff() } as unknown as ReportData;
    const html = buildGlossyHtml(report);
    expect(html).toContain('id="page-changes"');
    expect(html).toContain("function renderChanges()");
    expect(html).toContain("0123456789abcdef");
    const scripts = [...html.matchAll(/<script(?![^>]*\b(?:src|type)=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
    for (const code of scripts) expect(() => new vm.Script(code)).not.toThrow();
  });
});

describe("get_behaviour_diff MCP tool", () => {
  function dirWithDiff(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bd-mcp-"));
    fs.writeFileSync(path.join(dir, DIFF_FILE), JSON.stringify(sampleDiff()));
    return dir;
  }

  it("returns the diff without heatmap cells, filtered by severity, kind and feature", async () => {
    const tool = getBehaviourDiffTool(dirWithDiff());
    const all = await tool.execute({});
    expect(all).toMatchObject({ diffHash: "0123456789abcdef", returned: 2 });
    expect(all.scenarios[1].visualChanges[0]).not.toHaveProperty("changedCells");
    expect((await tool.execute({ severity: "high" })).scenarios.map(s => s.key)).toEqual(["k1"]);
    expect((await tool.execute({ kind: "visual" })).scenarios.map(s => s.key)).toEqual(["k2"]);
    expect((await tool.execute({ feature: "login" })).scenarios.map(s => s.key)).toEqual(["k2"]);
    expect((await tool.execute({ limit: 1 })).returned).toBe(1);
  });

  it("validates arguments and reports a missing diff", async () => {
    const tool = getBehaviourDiffTool(dirWithDiff());
    await expect(tool.execute({ bogus: 1 })).rejects.toBeInstanceOf(McpToolError);
    await expect(getBehaviourDiffTool(os.tmpdir() + "/nope-" + Date.now()).execute({})).rejects.toMatchObject({ code: -32001 });
    const bad = fs.mkdtempSync(path.join(os.tmpdir(), "bd-bad-"));
    fs.writeFileSync(path.join(bad, DIFF_FILE), "{");
    await expect(getBehaviourDiffTool(bad).execute({})).rejects.toMatchObject({ code: -32001 });
  });
});
