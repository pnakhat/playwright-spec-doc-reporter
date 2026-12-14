import { describe, it, expect } from "vitest";
import { decodePng, fingerprintImage } from "../src/behaviourDiff/png.js";
import { diffBehaviourLists, diffSnapshots, hashChanges, similarity } from "../src/behaviourDiff/diff.js";
import type { BehaviourSnapshot, ScenarioSnapshot, ShotFingerprint } from "../src/behaviourDiff/types.js";
import { screenshot } from "./helpers/pngEncoder.js";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

function scenario(title: string, over: Partial<ScenarioSnapshot> = {}, behaviours: string[] = ["Opens the page", "Does the thing"]): ScenarioSnapshot {
  return {
    key: `chromium › login.spec.ts › Login › ${title}`,
    testId: "id-" + title.replace(/\W+/g, "-"),
    feature: "Login",
    scenario: title,
    file: "tests/login.spec.ts",
    project: "chromium",
    tags: [],
    outcome: "passed",
    flaky: false,
    behaviours: behaviours.map(name => ({ name, status: "passed", shots: [] })),
    shots: [],
    ...over,
  };
}

function snap(scenarios: ScenarioSnapshot[]): BehaviourSnapshot {
  return { schemaVersion: "1", generatedAt: "2026-01-01T00:00:00Z", scenarios };
}

function shot(path: string, rect?: Parameters<typeof screenshot>[2]): ShotFingerprint {
  const png = screenshot(128, 128, rect);
  const img = decodePng(png)!;
  return { path, sha1: png.toString("base64").slice(-24) + path, width: 128, height: 128, grid: fingerprintImage(img) };
}

// ─── Text and list helpers ────────────────────────────────────────────────────

describe("similarity", () => {
  it("is 1 for equal text (ignoring case and edges) and 0 for empty", () => {
    expect(similarity("Sign in", " sign IN ")).toBe(1);
    expect(similarity("", "x")).toBe(0);
  });
  it("is high for small edits and low for different text", () => {
    expect(similarity("User signs in", "User signs in again")).toBeGreaterThan(0.6);
    expect(similarity("User signs in", "Cart is empty")).toBeLessThan(0.4);
  });
});

describe("diffBehaviourLists", () => {
  it("keeps matches and finds additions and removals", () => {
    const ops = diffBehaviourLists(["a", "b", "c"], ["a", "c", "d"]);
    expect(ops).toEqual([
      { type: "same", before: 0, after: 0 },
      { type: "removed", before: 1 },
      { type: "same", before: 2, after: 1 },
      { type: "added", after: 2 },
    ]);
  });
  it("pairs a similar removal and addition as a rewording", () => {
    const ops = diffBehaviourLists(["Open page", "User submits valid credentials"], ["Open page", "User submits valid login details"]);
    expect(ops[1]).toEqual({ type: "reworded", before: 1, after: 1 });
  });
  it("does not pair unrelated steps", () => {
    const ops = diffBehaviourLists(["Pays by card"], ["Sees a welcome message"]);
    expect(ops.map(o => o.type).sort()).toEqual(["added", "removed"]);
  });
  it("matches case-insensitively", () => {
    expect(diffBehaviourLists(["Open Page"], ["open page"])).toEqual([{ type: "same", before: 0, after: 0 }]);
  });
});

// ─── Scenario changes ─────────────────────────────────────────────────────────

describe("diffSnapshots", () => {
  it("reports nothing for identical snapshots", () => {
    const a = snap([scenario("signs in"), scenario("signs out")]);
    const result = diffSnapshots(a, structuredClone(a));
    expect(result.scenarios).toEqual([]);
    expect(result.summary).toMatchObject({ unchanged: 2, changedScenarios: 0, totalBefore: 2, totalAfter: 2 });
    expect(result.diffHash).toBe("none");
  });

  it("finds new and removed scenarios", () => {
    const result = diffSnapshots(snap([scenario("pays with PayPal", {}, ["Opens checkout", "Chooses PayPal"])]),
      snap([scenario("resets a password", {}, ["Opens account", "Asks for a reset link"])]));
    const byKind = Object.fromEntries(result.scenarios.map(d => [d.change, d]));
    expect(byKind.added.scenario).toBe("resets a password");
    expect(byKind.added.outcomeAfter).toBe("passed");
    expect(byKind.removed.scenario).toBe("pays with PayPal");
    expect(byKind.removed.severity).toBe("high");
    expect(byKind.removed.testId).toBeUndefined();
    expect(result.summary).toMatchObject({ added: 1, removed: 1, high: 1, medium: 1 });
  });

  it("treats a removed scenario that was already skipped as low impact", () => {
    const result = diffSnapshots(snap([scenario("old", { outcome: "skipped" })]), snap([]));
    expect(result.scenarios[0].severity).toBe("low");
  });

  it("treats a new failing scenario as high impact and counts it as broken", () => {
    const result = diffSnapshots(snap([]), snap([scenario("new and failing", { outcome: "failed" })]));
    expect(result.scenarios[0].severity).toBe("high");
    expect(result.summary.broken).toBe(1);
  });

  it("detects a renamed scenario with the same behaviours", () => {
    const before = scenario("guest can browse without signing in", {}, ["Guest opens the shop", "Guest sees products"]);
    const after = scenario("guest can browse the shop without an account", {}, ["Guest opens the shop", "Guest sees products"]);
    const result = diffSnapshots(snap([before]), snap([after]));
    expect(result.scenarios).toHaveLength(1);
    expect(result.scenarios[0]).toMatchObject({
      change: "changed",
      kinds: ["renamed"],
      previousScenario: "guest can browse without signing in",
      previousKey: before.key,
    });
    expect(result.summary.renamed).toBe(1);
  });

  it("does not pair scenarios of different projects as renames", () => {
    const result = diffSnapshots(snap([scenario("a test", { project: "chromium" })]),
      snap([scenario("a test!", { project: "firefox", key: "firefox › x" })]));
    expect(result.scenarios.map(d => d.change).sort()).toEqual(["added", "removed"]);
  });

  it("reports outcome changes: broken, fixed, skipped, unskipped", () => {
    const before = snap([
      scenario("b"), scenario("f", { outcome: "failed" }), scenario("s"), scenario("u", { outcome: "skipped" }),
    ]);
    const after = snap([
      scenario("b", { outcome: "failed" }), scenario("f"), scenario("s", { outcome: "skipped" }), scenario("u"),
    ]);
    const kinds = Object.fromEntries(diffSnapshots(before, after).scenarios.map(d => [d.scenario, d.kinds]));
    expect(kinds).toEqual({ b: ["broken"], f: ["fixed"], s: ["skipped"], u: ["unskipped"] });
  });

  it("lists behaviour additions, removals and rewordings", () => {
    const before = scenario("signs in", {}, ["Opens the page", "Enters valid credentials", "Accepts cookies", "Sees orders"]);
    const after = scenario("signs in", {}, ["Opens the page", "Enters valid login credentials", "Sees a welcome message", "Sees orders"]);
    const [d] = diffSnapshots(snap([before]), snap([after])).scenarios;
    expect(d.kinds).toEqual(["behaviours"]);
    expect(d.severity).toBe("medium");
    expect(d.behaviourChanges).toEqual(expect.arrayContaining([
      { kind: "reworded", name: "Enters valid login credentials", previousName: "Enters valid credentials", index: 1 },
      { kind: "removed", name: "Accepts cookies", index: 2 },
      { kind: "added", name: "Sees a welcome message", index: 2 },
    ]));
    expect(d.behaviourNames).toEqual(after.behaviours.map(b => b.name));
  });

  it("marks behaviours after the failure of a broken test as not reached, not removed", () => {
    const before = scenario("checkout", {}, ["Opens cart", "Pays", "Sees receipt"]);
    const after = scenario("checkout", { outcome: "failed" }, ["Opens cart", "Pays"]);
    after.behaviours[1].status = "failed";
    const [d] = diffSnapshots(snap([before]), snap([after])).scenarios;
    expect(d.kinds).toEqual(["broken"]);
    expect(d.behaviourChanges).toEqual([
      { kind: "broken", name: "Pays", index: 1 },
      { kind: "unreached", name: "Sees receipt", index: 2 },
    ]);
  });

  it("reports changed descriptions, tags and features", () => {
    const before = scenario("signs in", { description: "Old", tags: ["@smoke", "@login"] });
    const after = scenario("signs in", { description: "New", tags: ["@login", "@critical"], feature: "Authentication" });
    const [d] = diffSnapshots(snap([before]), snap([after])).scenarios;
    expect(d.kinds.sort()).toEqual(["described", "moved", "tags"]);
    expect(d).toMatchObject({ descriptionBefore: "Old", descriptionAfter: "New", tagsAdded: ["@critical"], tagsRemoved: ["@smoke"], previousFeature: "Login" });
  });

  it("reports screenshots that look different, per behaviour", () => {
    const before = scenario("home");
    const after = scenario("home");
    before.behaviours[1].shots = [shot("spec-doc-data/before.png")];
    after.behaviours[1].shots = [shot("spec-doc-data/after.png", { x: 0, y: 0, w: 64, h: 64, rgb: [0, 0, 0] })];
    const [d] = diffSnapshots(snap([before]), snap([after])).scenarios;
    expect(d.kinds).toEqual(["visual"]);
    expect(d.visualChanges).toHaveLength(1);
    expect(d.visualChanges[0]).toMatchObject({
      behaviour: "Does the thing",
      shotIndex: 0,
      beforePath: "spec-doc-data/before.png",
      afterPath: "spec-doc-data/after.png",
      method: "fingerprint",
      changedRatio: 0.25,
    });
    expect(d.visualChanges[0].changedCells).toHaveLength(256);
  });

  it("ignores screenshot changes below the threshold, and can be turned off", () => {
    const before = scenario("home", { shots: [shot("a.png")] });
    const after = scenario("home", { shots: [shot("b.png", { x: 0, y: 0, w: 8, h: 8, rgb: [0, 0, 0] })] });
    expect(diffSnapshots(snap([before]), snap([after])).scenarios).toEqual([]);
    expect(diffSnapshots(snap([before]), snap([after]), { screenshotThreshold: 0.001 }).scenarios[0].visualChanges[0].behaviour).toBeUndefined();
    expect(diffSnapshots(snap([before]), snap([after]), { screenshotThreshold: 0.001, compareScreenshots: false }).scenarios).toEqual([]);
  });

  it("compares images it cannot decode by hash", () => {
    const before = scenario("home", { shots: [{ path: "a.jpg", sha1: "1" }] });
    const after = scenario("home", { shots: [{ path: "b.jpg", sha1: "2" }] });
    const [d] = diffSnapshots(snap([before]), snap([after])).scenarios;
    expect(d.visualChanges[0]).toMatchObject({ method: "hash", changedRatio: 1 });
    const same = scenario("home", { shots: [{ path: "c.jpg", sha1: "1" }] });
    expect(diffSnapshots(snap([before]), snap([same])).scenarios).toEqual([]);
  });

  it("does not compare screenshots when the outcome flipped", () => {
    const before = scenario("home", { shots: [shot("a.png")] });
    const after = scenario("home", { outcome: "failed", shots: [shot("b.png", { x: 0, y: 0, w: 128, h: 128, rgb: [0, 0, 0] })] });
    const [d] = diffSnapshots(snap([before]), snap([after])).scenarios;
    expect(d.kinds).toEqual(["broken"]);
    expect(d.visualChanges).toEqual([]);
  });

  it("asks wasRemoved before reporting a missing scenario as removed", () => {
    const result = diffSnapshots(snap([scenario("elsewhere", { file: "tests/other.spec.ts", key: "other" })]), snap([]), {
      wasRemoved: s => s.file !== "tests/other.spec.ts",
    });
    expect(result.scenarios).toEqual([]);
    expect(result.summary.notRun).toBe(1);
  });

  it("sorts by impact, then feature", () => {
    const result = diffSnapshots(
      snap([scenario("z", { feature: "A" }), scenario("y", { feature: "B" })]),
      snap([scenario("z", { feature: "A", tags: ["@x"] }), scenario("y", { feature: "B", outcome: "failed" }), scenario("new", { feature: "A" })]),
    );
    expect(result.scenarios.map(d => d.severity)).toEqual(["high", "medium", "low"]);
  });
});

describe("hashChanges", () => {
  it("is stable across runs whose pixel ratios differ", () => {
    const before = scenario("home");
    before.behaviours[0].shots = [shot("a.png")];
    const afterA = scenario("home");
    afterA.behaviours[0].shots = [shot("b.png", { x: 0, y: 0, w: 64, h: 64, rgb: [0, 0, 0] })];
    const afterB = scenario("home");
    afterB.behaviours[0].shots = [shot("c.png", { x: 0, y: 0, w: 70, h: 70, rgb: [0, 0, 0] })];
    const a = diffSnapshots(snap([before]), snap([afterA]));
    const b = diffSnapshots(snap([before]), snap([afterB]));
    expect(a.scenarios[0].visualChanges[0].changedRatio).not.toBe(b.scenarios[0].visualChanges[0].changedRatio);
    expect(a.diffHash).toBe(b.diffHash);
    expect(a.diffHash).toMatch(/^[0-9a-f]{16}$/);
  });

  it("changes when the change set changes, regardless of order", () => {
    const base = snap([scenario("a"), scenario("b")]);
    const one = diffSnapshots(base, snap([scenario("a", { outcome: "failed" }), scenario("b")]));
    const two = diffSnapshots(base, snap([scenario("a", { outcome: "failed" }), scenario("b", { outcome: "failed" })]));
    expect(one.diffHash).not.toBe(two.diffHash);
    expect(hashChanges([...two.scenarios].reverse())).toBe(two.diffHash);
    expect(hashChanges([])).toBe("none");
  });
});
