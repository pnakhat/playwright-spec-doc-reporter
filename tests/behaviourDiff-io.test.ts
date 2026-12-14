import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { NormalizedTestResult } from "../src/types/index.js";
import { buildBehaviourSnapshot, featureName, scenarioKey, SNAPSHOT_FILE } from "../src/behaviourDiff/snapshot.js";
import {
  copySnapshotWithImages,
  importBaselineImage,
  loadSnapshotFrom,
  preservePreviousRun,
  PREVIOUS_DIR,
  resolveBaseline,
} from "../src/behaviourDiff/baseline.js";
import { addApproval, compactSummary, findApproval, readApprovals } from "../src/behaviourDiff/approvals.js";
import { compareWithBaseline, DIFF_FILE, gateTriggered, runBehaviourDiff } from "../src/behaviourDiff/index.js";
import { buildBehaviourDiffMarkdown } from "../src/behaviourDiff/markdown.js";
import { parseArgs, runApproveCommand, runBaselineCommand, runDiffCommand } from "../src/behaviourDiff/cli.js";
import type { BehaviourDiffResult, BehaviourSnapshot } from "../src/behaviourDiff/types.js";
import { screenshot } from "./helpers/pngEncoder.js";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

function tmp(prefix = "bd-"): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function testResult(title: string, over: Partial<NormalizedTestResult> = {}): NormalizedTestResult {
  return {
    id: "id-" + title.replace(/\W+/g, "-"),
    suite: "Login",
    file: "tests/login.spec.ts",
    title,
    fullName: ` › chromium › login.spec.ts › Login › ${title}`,
    status: "passed",
    expectedStatus: "passed",
    flaky: false,
    retries: 0,
    retryIndex: 0,
    durationMs: 10,
    projectName: "chromium",
    attachments: [],
    artifacts: { screenshots: [], videos: [], traces: [] },
    consoleLogs: [],
    tags: ["@smoke"],
    steps: [],
    ...over,
  };
}

function step(title: string, category = "test.step", screenshots: string[] = [], failed = false) {
  return { title, category, durationMs: 1, status: failed ? "failed" as const : "passed" as const, screenshots, error: failed ? "boom" : undefined };
}

/** A report folder with one PNG per entry, at spec-doc-data/<name>.png. */
function reportWithShots(shots: Record<string, Buffer>): string {
  const dir = tmp("report-");
  fs.mkdirSync(path.join(dir, "spec-doc-data"), { recursive: true });
  for (const [name, png] of Object.entries(shots)) fs.writeFileSync(path.join(dir, "spec-doc-data", name + ".png"), png);
  return dir;
}

// ─── Snapshot ─────────────────────────────────────────────────────────────────

describe("buildBehaviourSnapshot", () => {
  it("names features the way the Docs tab does", () => {
    expect(featureName(testResult("x"))).toBe("Login");
    expect(featureName(testResult("x", { fullName: " › chromium › cart.spec.ts › x" }))).toBe("cart");
    expect(featureName(testResult("x", { fullName: " ›  › cart.spec.ts › Cart › Empty › x" }))).toBe("Cart > Empty");
    expect(featureName(testResult("x", { featureMeta: { name: "Accounts" } }))).toBe("Accounts");
    expect(featureName(testResult("x", { fullName: "x", suite: "" }))).toBe("login");
    expect(scenarioKey(testResult("signs in"))).toBe("chromium › login.spec.ts › Login › signs in");
  });

  it("uses test.step titles as behaviours and gives them the screenshots taken inside them", () => {
    const dir = reportWithShots({ a: screenshot(32, 32), b: screenshot(32, 32, { x: 0, y: 0, w: 8, h: 8, rgb: [0, 0, 0] }) });
    const test = testResult("signs in", {
      steps: [
        step("Opens the page"),
        step("page.goto(/login)", "pw:api"),
        step("Sees orders"),
        step("expect.toBeVisible", "expect", ["spec-doc-data/a.png"]),
      ],
      artifacts: { screenshots: ["spec-doc-data/a.png", "spec-doc-data/b.png"], videos: [], traces: [] },
      scenarioDescription: "Valid users land on the dashboard",
      featureMeta: { name: "Login", description: "Sign-in" },
    });
    const snap = buildBehaviourSnapshot([test], { reportDirAbs: dir, reportTitle: "T", branch: "main", commit: "abc" });
    expect(snap).toMatchObject({ schemaVersion: "1", reportTitle: "T", branch: "main", commit: "abc" });
    const [sc] = snap.scenarios;
    expect(sc.behaviours.map(b => b.name)).toEqual(["Opens the page", "Sees orders"]);
    expect(sc.behaviours[1].shots).toHaveLength(1);
    expect(sc.behaviours[1].shots[0]).toMatchObject({ path: "spec-doc-data/a.png", width: 32, height: 32 });
    expect(sc.behaviours[1].shots[0].grid).toBeTruthy();
    // b.png is not inside any step: it stays a scenario-level screenshot. a.png is not repeated.
    expect(sc.shots.map(s => s.path)).toEqual(["spec-doc-data/b.png"]);
    expect(sc).toMatchObject({ description: "Valid users land on the dashboard", featureDescription: "Sign-in", project: "chromium", outcome: "passed", tags: ["@smoke"] });
  });

  it("marks a behaviour failed when an action inside it failed", () => {
    const test = testResult("fails", { status: "failed", steps: [step("Pays"), step("click", "pw:api", [], true)] });
    const [sc] = buildBehaviourSnapshot([test], { reportDirAbs: tmp() }).scenarios;
    expect(sc).toMatchObject({ outcome: "failed", behaviours: [{ name: "Pays", status: "failed" }] });
  });

  it("uses every step when there are no test.step titles, and addBehaviour annotations first", () => {
    const raw = testResult("raw", { steps: [step("page.goto", "pw:api"), step("expect", "expect")] });
    const ann = testResult("ann", { behaviours: ["User logs in", "User sees orders"], steps: [step("ignored")] });
    const [a, r] = buildBehaviourSnapshot([raw, ann], { reportDirAbs: tmp() }).scenarios;
    expect(r.behaviours.map(b => b.name)).toEqual(["page.goto", "expect"]);
    expect(a.behaviours).toEqual([{ name: "User logs in", status: "passed", shots: [] }, { name: "User sees orders", status: "passed", shots: [] }]);
  });

  it("maps flaky to passed and timedOut to failed", () => {
    const snap = buildBehaviourSnapshot([
      testResult("f", { status: "flaky" }), testResult("t", { status: "timedOut" }), testResult("s", { status: "skipped" }),
    ], { reportDirAbs: tmp() });
    expect(Object.fromEntries(snap.scenarios.map(s => [s.scenario, [s.outcome, s.flaky]])))
      .toEqual({ f: ["passed", true], t: ["failed", false], s: ["skipped", false] });
  });

  it("skips missing screenshot files and leaves JPEGs without a fingerprint", () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, "shot.jpg"), Buffer.from([0xff, 0xd8, 0xff]));
    const test = testResult("x", { artifacts: { screenshots: ["missing.png", "shot.jpg", "https://cdn/x.png"], videos: [], traces: [] } });
    const [sc] = buildBehaviourSnapshot([test], { reportDirAbs: dir }).scenarios;
    expect(sc.shots).toHaveLength(1);
    expect(sc.shots[0].path).toBe("shot.jpg");
    expect(sc.shots[0].grid).toBeUndefined();
  });

  it("can skip fingerprints", () => {
    const dir = reportWithShots({ a: screenshot(8, 8) });
    const test = testResult("x", { artifacts: { screenshots: ["spec-doc-data/a.png"], videos: [], traces: [] } });
    const [sc] = buildBehaviourSnapshot([test], { reportDirAbs: dir, fingerprints: false }).scenarios;
    expect(sc.shots[0].grid).toBeUndefined();
    expect(sc.shots[0].sha1).toMatch(/^[0-9a-f]{40}$/);
  });
});

// ─── Baselines ────────────────────────────────────────────────────────────────

function writeSnapshot(dir: string, snapshot: BehaviourSnapshot): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, SNAPSHOT_FILE), JSON.stringify(snapshot));
}

const EMPTY: BehaviourSnapshot = { schemaVersion: "1", generatedAt: "2026-01-01T00:00:00Z", scenarios: [] };

describe("baselines", () => {
  let root: string;
  let out: string;
  beforeEach(() => {
    root = tmp("project-");
    out = path.join(root, "spec-doc-report");
  });

  it("loads a snapshot from a folder or a file, and rejects anything else", () => {
    writeSnapshot(path.join(root, "b"), EMPTY);
    expect(loadSnapshotFrom(path.join(root, "b"))?.dir).toBe(path.join(root, "b"));
    expect(loadSnapshotFrom(path.join(root, "b", SNAPSHOT_FILE))?.snapshot.generatedAt).toBe(EMPTY.generatedAt);
    fs.writeFileSync(path.join(root, "bad.json"), JSON.stringify({ hello: 1 }));
    expect(loadSnapshotFrom(path.join(root, "bad.json"))).toBeUndefined();
    expect(loadSnapshotFrom(path.join(root, "nope"))).toBeUndefined();
  });

  it("resolves the configured path, then $SPEC_DOC_BASELINE, then spec-doc-baseline, then the previous run", () => {
    const opts = { projectRoot: root, outputDirAbs: out, env: {} as NodeJS.ProcessEnv };
    expect(resolveBaseline(opts)).toBeUndefined();

    writeSnapshot(path.join(out, PREVIOUS_DIR), { ...EMPTY, generatedAt: "previous" });
    expect(resolveBaseline(opts)).toMatchObject({ kind: "previous", source: "previous run" });

    writeSnapshot(path.join(root, "spec-doc-baseline"), { ...EMPTY, generatedAt: "committed" });
    expect(resolveBaseline(opts)).toMatchObject({ kind: "committed", source: "spec-doc-baseline" });
    expect(resolveBaseline({ ...opts, baseline: "previous" })?.snapshot.generatedAt).toBe("previous");

    writeSnapshot(path.join(root, "from-env"), { ...EMPTY, generatedAt: "env" });
    expect(resolveBaseline({ ...opts, env: { SPEC_DOC_BASELINE: "from-env" } })).toMatchObject({ kind: "configured", source: "from-env" });

    writeSnapshot(path.join(root, "main-report"), { ...EMPTY, generatedAt: "configured" });
    expect(resolveBaseline({ ...opts, baseline: "main-report", env: { SPEC_DOC_BASELINE: "from-env" } })?.snapshot.generatedAt).toBe("configured");
    expect(resolveBaseline({ ...opts, baseline: "missing" })).toBeUndefined();
  });

  it("keeps the previous run's snapshot and images before the artifacts folder is cleared", () => {
    fs.mkdirSync(path.join(out, "spec-doc-data"), { recursive: true });
    fs.writeFileSync(path.join(out, "spec-doc-data", "a.png"), "img");
    const snapshot: BehaviourSnapshot = {
      ...EMPTY,
      scenarios: [{
        key: "k", testId: "t", feature: "F", scenario: "S", file: "f", tags: [], outcome: "passed", flaky: false,
        behaviours: [{ name: "b", status: "passed", shots: [{ path: "spec-doc-data/a.png", sha1: "1" }] }],
        shots: [{ path: "../escape.png", sha1: "2" }],
      }],
    };
    writeSnapshot(out, snapshot);
    expect(preservePreviousRun(out)).toBe(true);
    expect(fs.readFileSync(path.join(out, PREVIOUS_DIR, "spec-doc-data", "a.png"), "utf-8")).toBe("img");
    expect(fs.existsSync(path.join(out, PREVIOUS_DIR, SNAPSHOT_FILE))).toBe(true);
    expect(preservePreviousRun(path.join(root, "empty"))).toBe(false);
  });

  it("copies a baseline image into the report, and refuses paths outside the baseline", () => {
    const base = path.join(root, "base");
    fs.mkdirSync(path.join(base, "spec-doc-data"), { recursive: true });
    fs.writeFileSync(path.join(base, "spec-doc-data", "x.png"), "img");
    const rel = importBaselineImage(base, "spec-doc-data/x.png", "abcdef0123456789abcdef", out);
    expect(rel).toBe("spec-doc-data/baseline/abcdef0123456789abcd.png");
    expect(fs.readFileSync(path.join(out, rel!), "utf-8")).toBe("img");
    expect(importBaselineImage(base, "../x.png", "1", out)).toBeUndefined();
    expect(importBaselineImage(base, "spec-doc-data/none.png", "1", out)).toBeUndefined();
  });

  it("copySnapshotWithImages writes the snapshot and the images it refers to", () => {
    const src = reportWithShots({ a: screenshot(4, 4) });
    const snap = buildBehaviourSnapshot([testResult("x", { artifacts: { screenshots: ["spec-doc-data/a.png"], videos: [], traces: [] } })], { reportDirAbs: src });
    const dest = path.join(root, "copy");
    expect(copySnapshotWithImages(snap, src, dest)).toBe(1);
    expect(fs.existsSync(path.join(dest, "spec-doc-data", "a.png"))).toBe(true);
    expect(loadSnapshotFrom(dest)?.snapshot.scenarios).toHaveLength(1);
  });
});

// ─── Approvals ────────────────────────────────────────────────────────────────

describe("approvals", () => {
  it("adds, finds and replaces approvals", () => {
    const file = path.join(tmp(), "nested", "spec-doc-approvals.json");
    expect(readApprovals(file).approvals).toEqual([]);
    addApproval(file, { diffHash: "h1", approvedBy: "Jane", note: "ok", now: new Date("2026-01-01T00:00:00Z"), summary: { added: 1, removed: 0 } });
    addApproval(file, { diffHash: "h1", approvedBy: "Jane", note: "updated" });
    addApproval(file, { diffHash: "h2", approvedBy: "Raj" });
    const all = readApprovals(file).approvals;
    expect(all).toHaveLength(2);
    expect(findApproval(file, "h1")).toMatchObject({ approvedBy: "Jane", note: "updated" });
    expect(findApproval(file, "h3")).toBeUndefined();
    expect(findApproval(file, "none")).toBeUndefined();
  });

  it("refuses to approve nothing or without a name", () => {
    const file = path.join(tmp(), "a.json");
    expect(() => addApproval(file, { diffHash: "none", approvedBy: "Jane" })).toThrow(/no behaviour changes/);
    expect(() => addApproval(file, { diffHash: "h", approvedBy: "  " })).toThrow(/approver/);
  });

  it("ignores malformed entries and keeps only non-zero counts", () => {
    const file = path.join(tmp(), "a.json");
    fs.writeFileSync(file, JSON.stringify({ approvals: [{ diffHash: 1 }, { diffHash: "h", approvedBy: "J", approvedAt: "x" }] }));
    expect(readApprovals(file).approvals).toHaveLength(1);
    fs.writeFileSync(file, "{not json");
    expect(readApprovals(file).approvals).toEqual([]);
    expect(compactSummary({ added: 2, removed: 0, broken: 1 })).toEqual({ added: 2, broken: 1 });
    expect(compactSummary(undefined)).toBeUndefined();
  });
});

// ─── compareWithBaseline / runBehaviourDiff ───────────────────────────────────

describe("compareWithBaseline", () => {
  const baselineSnap = (dir: string) => buildBehaviourSnapshot([
    testResult("signs in", { steps: [step("Opens the page"), step("Sees orders")] }),
    testResult("pays", { file: "tests/login.spec.ts" }),
  ], { reportDirAbs: dir });

  it("reports no baseline", () => {
    const dir = tmp();
    const diff = compareWithBaseline({ current: baselineSnap(dir), outputDirAbs: dir, projectRoot: dir, config: {} });
    expect(diff).toMatchObject({ baseline: { kind: "none" }, scenarios: [], diffHash: "none", gateFailed: false, summary: { totalAfter: 2 } });
  });

  it("fails the gate on configured kinds until the change set is approved", () => {
    const dir = tmp();
    const baseline = { snapshot: baselineSnap(dir), dir, source: "base", kind: "configured" as const };
    const current = buildBehaviourSnapshot([testResult("signs in", { steps: [step("Opens the page"), step("Sees orders")] })], { reportDirAbs: dir });
    const config = { failOn: ["removed" as const] };
    const first = compareWithBaseline({ current, baseline, outputDirAbs: dir, projectRoot: dir, config });
    expect(first).toMatchObject({ gateFailed: true, approved: false, failOn: ["removed"], summary: { removed: 1 } });

    addApproval(path.join(dir, "spec-doc-approvals.json"), { diffHash: first.diffHash, approvedBy: "PO" });
    const second = compareWithBaseline({ current, baseline, outputDirAbs: dir, projectRoot: dir, config });
    expect(second).toMatchObject({ gateFailed: false, approved: true, approval: { approvedBy: "PO" } });

    const lenient = compareWithBaseline({ current, baseline, outputDirAbs: dir, projectRoot: dir, config: { failOn: ["broken"] } });
    expect(lenient.gateFailed).toBe(false);
  });

  it("counts scenarios from files that did not run, or from a filtered run, as not run", () => {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, "tests"));
    fs.writeFileSync(path.join(dir, "tests", "other.spec.ts"), "");
    const baseline = {
      snapshot: buildBehaviourSnapshot([testResult("a"), testResult("b", { file: "tests/other.spec.ts", fullName: "other › b" }),
        testResult("c", { file: "tests/deleted.spec.ts", fullName: "deleted › c" })], { reportDirAbs: dir }),
      dir, source: "b", kind: "configured" as const,
    };
    const current = buildBehaviourSnapshot([testResult("a")], { reportDirAbs: dir });
    const diff = compareWithBaseline({ current, baseline, outputDirAbs: dir, projectRoot: dir, config: {} });
    expect(diff.summary).toMatchObject({ notRun: 1, removed: 1 });
    expect(diff.scenarios[0].scenario).toBe("c");
    const filtered = compareWithBaseline({ current, baseline, outputDirAbs: dir, projectRoot: dir, config: {}, filteredRun: true });
    expect(filtered.summary).toMatchObject({ notRun: 2, removed: 0 });
  });

  it("counts scenarios of projects that did not run as not run", () => {
    const dir = tmp();
    const baseline = {
      snapshot: buildBehaviourSnapshot([testResult("a"), testResult("a", { projectName: "firefox", fullName: " › firefox › login.spec.ts › Login › a" })], { reportDirAbs: dir }),
      dir, source: "b", kind: "configured" as const,
    };
    const current = buildBehaviourSnapshot([testResult("a")], { reportDirAbs: dir });
    const diff = compareWithBaseline({ current, baseline, outputDirAbs: dir, projectRoot: dir, config: {} });
    expect(diff.summary).toMatchObject({ notRun: 1, removed: 0 });
  });

  it("copies baseline images for visual changes into the report", () => {
    const base = reportWithShots({ a: screenshot(64, 64) });
    const out = reportWithShots({ b: screenshot(64, 64, { x: 0, y: 0, w: 32, h: 32, rgb: [0, 0, 0] }) });
    const baseline = {
      snapshot: buildBehaviourSnapshot([testResult("x", { artifacts: { screenshots: ["spec-doc-data/a.png"], videos: [], traces: [] } })], { reportDirAbs: base }),
      dir: base, source: "base", kind: "configured" as const,
    };
    const current = buildBehaviourSnapshot([testResult("x", { artifacts: { screenshots: ["spec-doc-data/b.png"], videos: [], traces: [] } })], { reportDirAbs: out });
    const diff = compareWithBaseline({ current, baseline, outputDirAbs: out, projectRoot: out, config: {} });
    const v = diff.scenarios[0].visualChanges[0];
    expect(v.afterPath).toBe("spec-doc-data/b.png");
    expect(v.beforePath).toMatch(/^spec-doc-data\/baseline\/[0-9a-f]{20}\.png$/);
    expect(fs.existsSync(path.join(out, v.beforePath!))).toBe(true);
  });

  it("gateTriggered handles 'any' and new failing scenarios", () => {
    const added = { kinds: ["added"], change: "added", outcomeAfter: "failed" } as never;
    expect(gateTriggered([added], [])).toBe(false);
    expect(gateTriggered([added], ["any"])).toBe(true);
    expect(gateTriggered([], ["any"])).toBe(false);
    expect(gateTriggered([added], ["broken"])).toBe(true);
    expect(gateTriggered([added], ["removed"])).toBe(false);
  });

  it("runBehaviourDiff writes the snapshot and the diff", () => {
    const root = tmp();
    const out = path.join(root, "report");
    const { diff } = runBehaviourDiff({ tests: [testResult("a")], config: { enabled: true }, projectRoot: root, outputDirAbs: out });
    expect(diff.baseline.kind).toBe("none");
    expect(fs.existsSync(path.join(out, SNAPSHOT_FILE))).toBe(true);
    expect(JSON.parse(fs.readFileSync(path.join(out, DIFF_FILE), "utf-8")).diffHash).toBe("none");
    // Second run compares with the previous one once it has been preserved.
    preservePreviousRun(out);
    const second = runBehaviourDiff({ tests: [testResult("a"), testResult("b")], config: { enabled: true }, projectRoot: root, outputDirAbs: out });
    expect(second.diff).toMatchObject({ baseline: { kind: "previous" }, summary: { added: 1 } });
  });
});

// ─── Markdown ─────────────────────────────────────────────────────────────────

describe("buildBehaviourDiffMarkdown", () => {
  function diffFor(over: Partial<BehaviourDiffResult>): BehaviourDiffResult {
    const dir = tmp();
    const baseline = {
      snapshot: buildBehaviourSnapshot([
        testResult("signs in", { steps: [step("Opens the page"), step("Enters credentials")] }),
        testResult("pays *fast*"),
      ], { reportDirAbs: dir }),
      dir, source: "main-report", kind: "configured" as const,
    };
    baseline.snapshot.branch = "main";
    baseline.snapshot.commit = "abc123";
    const current = buildBehaviourSnapshot([
      testResult("signs in", { status: "failed", steps: [step("Opens the page", "test.step", [], true)] }),
      testResult("resets password"),
    ], { reportDirAbs: dir });
    return { ...compareWithBaseline({ current, baseline, outputDirAbs: dir, projectRoot: dir, config: { failOn: ["removed"] } }), ...over };
  }

  it("summarises the changes, groups them by feature and explains how to approve", () => {
    const text = buildBehaviourDiffMarkdown(diffFor({}), { artifactUrl: "https://ci/report" });
    expect(text).toContain("### 🔀 Behaviour changes");
    expect(text).toContain("Compared with `main-report` (main @ abc123)");
    expect(text).toContain("💥 1 broken");
    expect(text).toContain("🗑️ 1 removed");
    expect(text).toContain("❌ **Approval required**");
    expect(text).toContain("**Login**");
    expect(text).toContain("**pays \\*fast\\***");
    expect(text).toContain("⚠️ No test covers this behaviour any more");
    expect(text).toContain("💥 Opens the page now fails");
    expect(text).toContain("⏹️ Enters credentials not reached");
    expect(text).toContain("[Review the changes with screenshots →](https://ci/report#/changes)");
    expect(text).toMatch(/approve --by "Your Name" --hash [0-9a-f]{16}/);
  });

  it("shows approval, limits the list and handles empty states", () => {
    const approved = buildBehaviourDiffMarkdown(diffFor({ approved: true, approval: { diffHash: "h", approvedBy: "Jane", approvedAt: "2026-03-04T00:00:00Z", note: "expected" } }), { maxScenarios: 1 });
    expect(approved).toContain("✅ **Approved** by Jane on 2026-03-04: “expected”");
    expect(approved).toContain("…and 2 more changed scenario(s)");
    expect(approved).not.toContain("approve --by");

    const none = buildBehaviourDiffMarkdown({ ...diffFor({}), baseline: { source: "none", kind: "none" } });
    expect(none).toContain("No baseline yet");
    const clean = buildBehaviourDiffMarkdown({ ...diffFor({}), scenarios: [], baseline: { source: "previous run", kind: "previous" } });
    expect(clean).toContain("No behaviour changes compared with the previous run");
  });
});

// ─── CLI ──────────────────────────────────────────────────────────────────────

describe("CLI commands", () => {
  function project(): { root: string; report: string } {
    const root = tmp("cli-");
    const report = path.join(root, "spec-doc-report");
    const snapshot = buildBehaviourSnapshot([testResult("a"), testResult("b")], { reportDirAbs: report });
    writeSnapshot(report, snapshot);
    return { root, report };
  }

  it("parses flags and positional arguments", () => {
    expect(parseArgs(["base", "--fail-on", "removed", "--update-baseline", "--by", "J"], ["update-baseline"]))
      .toEqual({ flags: { "fail-on": "removed", "update-baseline": true, by: "J" }, positional: ["base"] });
    expect(() => parseArgs(["--by"])).toThrow(/requires a value/);
  });

  it("baseline save copies the report's snapshot and records the approver", () => {
    const { root } = project();
    const res = runBaselineCommand(["save", "--by", "Jane"], root);
    expect(res.message).toContain("Saved baseline: 2 scenario(s)");
    expect(loadSnapshotFrom(path.join(root, "spec-doc-baseline"))?.snapshot.approvedBy).toBe("Jane");
    expect(() => runBaselineCommand(["load"], root)).toThrow(/Usage/);
  });

  it("diff compares a report with a baseline, writes the files and sets the exit code", () => {
    const { root, report } = project();
    const base = path.join(root, "base");
    writeSnapshot(base, buildBehaviourSnapshot([testResult("a"), testResult("b"), testResult("c")], { reportDirAbs: base }));
    const res = runDiffCommand(["base", "--fail-on", "removed", "--markdown", "comment.md"], root);
    expect(res.exitCode).toBe(1);
    expect(res.message).toContain("🗑️ 1 removed");
    expect(fs.readFileSync(path.join(root, "comment.md"), "utf-8")).toContain("Behaviour changes");
    const written = JSON.parse(fs.readFileSync(path.join(report, DIFF_FILE), "utf-8")) as BehaviourDiffResult;
    expect(written.gateFailed).toBe(true);
    expect(runDiffCommand(["base"], root).exitCode).toBe(0);
    expect(() => runDiffCommand([], root)).toThrow(/Usage/);
    expect(() => runDiffCommand(["nowhere"], root)).toThrow(/No behaviour-snapshot.json/);
  });

  it("diff rebuilds the snapshot from results.json and re-renders the report", () => {
    const root = tmp("cli-");
    const report = path.join(root, "spec-doc-report");
    fs.mkdirSync(report);
    fs.writeFileSync(path.join(report, "results.json"), JSON.stringify({ title: "R", tests: [testResult("a")], summary: {}, environment: {}, aiAnalyses: [], healingPayloads: [] }));
    writeSnapshot(path.join(root, "base"), buildBehaviourSnapshot([], { reportDirAbs: root }));
    const res = runDiffCommand(["base"], root);
    expect(res.message).toContain("updated index.html");
    expect(fs.readFileSync(path.join(report, "index.html"), "utf-8")).toContain('"behaviourDiff"');
  });

  it("approve records the report's change set, or a given hash, and can update the baseline", () => {
    const { root, report } = project();
    fs.writeFileSync(path.join(report, DIFF_FILE), JSON.stringify({ diffHash: "abc", summary: { added: 1, removed: 0 } }));
    const res = runApproveCommand(["--by", "Jane", "--note", "fine", "--update-baseline"], root);
    expect(res.message).toContain("Approved change set abc as Jane");
    expect(res.message).toContain("Saved baseline");
    expect(findApproval(path.join(root, "spec-doc-approvals.json"), "abc")).toMatchObject({ note: "fine", summary: { added: 1 } });
    runApproveCommand(["--by", "Raj", "--hash", "zzz", "--approvals", "custom.json"], root);
    expect(findApproval(path.join(root, "custom.json"), "zzz")?.summary).toBeUndefined();
    expect(() => runApproveCommand([], root)).toThrow(/--by/);
    expect(() => runApproveCommand(["--by", "J"], tmp())).toThrow(/No --hash/);
  });
});
