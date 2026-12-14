import { createHash } from "node:crypto";
import { compareFingerprints, FINGERPRINT_GRID } from "./png.js";
import type {
  BehaviourChange,
  BehaviourDiffSummary,
  BehaviourEntry,
  BehaviourSnapshot,
  ScenarioChangeKind,
  ScenarioDiff,
  ScenarioSnapshot,
  Severity,
  ShotFingerprint,
  VisualChange,
} from "./types.js";

// ─── Text similarity ──────────────────────────────────────────────────────────

/** Normalised Levenshtein similarity, 0 (different) – 1 (identical), case-insensitive. */
export function similarity(a: string, b: string): number {
  const s = a.toLowerCase().trim();
  const t = b.toLowerCase().trim();
  if (s === t) return 1;
  if (!s.length || !t.length) return 0;
  let prev = new Array<number>(t.length + 1);
  let cur = new Array<number>(t.length + 1);
  for (let j = 0; j <= t.length; j++) prev[j] = j;
  for (let i = 1; i <= s.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= t.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1));
    }
    [prev, cur] = [cur, prev];
  }
  return 1 - prev[t.length] / Math.max(s.length, t.length);
}

function jaccard(a: string[], b: string[]): number {
  const sa = new Set(a.map(x => x.toLowerCase()));
  const sb = new Set(b.map(x => x.toLowerCase()));
  if (sa.size === 0 && sb.size === 0) return 1;
  let inter = 0;
  for (const x of sa) if (sb.has(x)) inter++;
  return inter / (sa.size + sb.size - inter);
}

// ─── Behaviour list diff (LCS + reword pairing) ───────────────────────────────

type Op =
  | { type: "same"; before: number; after: number }
  | { type: "removed"; before: number }
  | { type: "added"; after: number }
  | { type: "reworded"; before: number; after: number };

/** Words a behaviour must share to count as reworded rather than removed + added. */
const REWORD_THRESHOLD = 0.5;

export function diffBehaviourLists(before: string[], after: string[]): Op[] {
  const n = before.length;
  const m = after.length;
  const eq = (i: number, j: number) => before[i].trim().toLowerCase() === after[j].trim().toLowerCase();
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = eq(i, j) ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const raw: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && eq(i, j)) { raw.push({ type: "same", before: i++, after: j++ }); }
    else if (j < m && (i >= n || lcs[i][j + 1] >= lcs[i + 1][j])) { raw.push({ type: "added", after: j++ }); }
    else { raw.push({ type: "removed", before: i++ }); }
  }
  // Within each run of removals/additions between matches, pair the most similar as rewordings.
  const ops: Op[] = [];
  let k = 0;
  while (k < raw.length) {
    if (raw[k].type === "same") { ops.push(raw[k++]); continue; }
    const removed: number[] = [];
    const added: number[] = [];
    while (k < raw.length && raw[k].type !== "same") {
      const op = raw[k++];
      if (op.type === "removed") removed.push(op.before);
      else if (op.type === "added") added.push(op.after);
    }
    const pairs = new Map<number, number>(); // after -> before
    const usedBefore = new Set<number>();
    const candidates: Array<{ b: number; a: number; s: number }> = [];
    for (const b of removed) for (const a of added) candidates.push({ b, a, s: similarity(before[b], after[a]) });
    candidates.sort((x, y) => y.s - x.s);
    for (const c of candidates) {
      if (c.s < REWORD_THRESHOLD) break;
      if (usedBefore.has(c.b) || pairs.has(c.a)) continue;
      usedBefore.add(c.b);
      pairs.set(c.a, c.b);
    }
    for (const b of removed) if (!usedBefore.has(b)) ops.push({ type: "removed", before: b });
    for (const a of added) {
      const b = pairs.get(a);
      ops.push(b === undefined ? { type: "added", after: a } : { type: "reworded", before: b, after: a });
    }
  }
  return ops;
}

// ─── Screenshots ──────────────────────────────────────────────────────────────

export interface DiffOptions {
  /** Share of the fingerprint grid that must change to report a visual change. Default: 0.02 */
  screenshotThreshold?: number;
  compareScreenshots?: boolean;
  /**
   * Decide whether a baseline scenario that is missing from the current run was removed (true)
   * or simply not run this time (false). Default: every missing scenario counts as removed.
   */
  wasRemoved?: (scenario: ScenarioSnapshot) => boolean;
}

function compareShots(
  before: ShotFingerprint[],
  after: ShotFingerprint[],
  behaviour: string | undefined,
  threshold: number
): VisualChange[] {
  const changes: VisualChange[] = [];
  const count = Math.min(before.length, after.length);
  for (let i = 0; i < count; i++) {
    const b = before[i];
    const a = after[i];
    if (b.sha1 === a.sha1) continue;
    const base: Omit<VisualChange, "changedRatio" | "changedCells" | "method"> = {
      shotIndex: i,
      beforePath: b.path,
      afterPath: a.path,
      grid: FINGERPRINT_GRID,
    };
    if (behaviour !== undefined) base.behaviour = behaviour;
    if (b.width && b.height) base.sizeBefore = { width: b.width, height: b.height };
    if (a.width && a.height) base.sizeAfter = { width: a.width, height: a.height };
    if (b.grid && a.grid) {
      const cmp = compareFingerprints(b.grid, a.grid);
      if (!cmp) continue;
      if (cmp.changedRatio < threshold) continue;
      changes.push({ ...base, changedRatio: round(cmp.changedRatio), changedCells: cmp.changedCells, method: "fingerprint" });
    } else if (!b.grid && !a.grid) {
      // Neither could be decoded (e.g. JPEG): the bytes differ, so report it, compared by hash.
      changes.push({ ...base, changedRatio: 1, changedCells: [], method: "hash" });
    }
  }
  return changes;
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

// ─── Scenario matching ────────────────────────────────────────────────────────

/** Minimum score for an unmatched removed + added pair to count as a rename. */
const RENAME_THRESHOLD = 0.6;

function renameScore(before: ScenarioSnapshot, after: ScenarioSnapshot): number {
  if ((before.project ?? "") !== (after.project ?? "")) return 0;
  const titleScore = similarity(before.scenario, after.scenario);
  const behaviours = before.behaviours.length + after.behaviours.length > 0
    ? jaccard(before.behaviours.map(b => b.name), after.behaviours.map(b => b.name))
    : titleScore;
  const place = before.file === after.file ? 1 : before.feature === after.feature ? 0.8 : 0.4;
  return (0.45 * titleScore + 0.55 * behaviours) * place;
}

const SEVERITY_OF: Record<ScenarioChangeKind, Severity> = {
  removed: "high",
  broken: "high",
  skipped: "high",
  added: "medium",
  renamed: "medium",
  behaviours: "medium",
  moved: "medium",
  visual: "low",
  described: "low",
  tags: "low",
  fixed: "low",
  unskipped: "low",
};

const SEVERITY_RANK: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

function severityOf(kinds: ScenarioChangeKind[], diff: Pick<ScenarioDiff, "outcomeBefore" | "outcomeAfter">): Severity {
  let best: Severity = "low";
  for (const kind of kinds) {
    let s = SEVERITY_OF[kind];
    // Removing a test that was already skipped loses no real coverage.
    if (kind === "removed" && diff.outcomeBefore === "skipped") s = "low";
    // A new scenario that fails is as urgent as a broken one.
    if (kind === "added" && diff.outcomeAfter === "failed") s = "high";
    if (SEVERITY_RANK[s] < SEVERITY_RANK[best]) best = s;
  }
  return best;
}

function compareScenario(before: ScenarioSnapshot, after: ScenarioSnapshot, options: Required<DiffOptions>): ScenarioDiff | undefined {
  const kinds: ScenarioChangeKind[] = [];
  const diff: ScenarioDiff = {
    key: after.key,
    testId: after.testId,
    feature: after.feature,
    scenario: after.scenario,
    file: after.file,
    change: "changed",
    kinds,
    severity: "low",
    outcomeBefore: before.outcome,
    outcomeAfter: after.outcome,
    behaviourNames: after.behaviours.map(b => b.name),
    behaviourChanges: [],
    visualChanges: [],
    tagsAdded: after.tags.filter(t => !before.tags.includes(t)),
    tagsRemoved: before.tags.filter(t => !after.tags.includes(t)),
  };
  if (after.project) diff.project = after.project;

  if (before.key !== after.key) {
    diff.previousKey = before.key;
    if (before.scenario !== after.scenario) {
      diff.previousScenario = before.scenario;
      kinds.push("renamed");
    }
  }
  if (before.feature !== after.feature) {
    diff.previousFeature = before.feature;
    kinds.push("moved");
  }

  if (before.outcome !== after.outcome) {
    if (after.outcome === "failed" && before.outcome === "passed") kinds.push("broken");
    else if (after.outcome === "passed" && before.outcome === "failed") kinds.push("fixed");
    else if (after.outcome === "skipped") kinds.push("skipped");
    else if (before.outcome === "skipped") kinds.push("unskipped");
  }

  const ops = diffBehaviourLists(before.behaviours.map(b => b.name), after.behaviours.map(b => b.name));
  // A failing test stops at the failure: behaviours after it did not run, they were not removed.
  let lastReached = -1;
  ops.forEach((op, idx) => { if (op.type !== "removed") lastReached = idx; });
  const stoppedEarly = after.outcome === "failed";
  const changes: BehaviourChange[] = [];
  const pairs: Array<{ b: BehaviourEntry; a: BehaviourEntry }> = [];
  for (const [idx, op] of ops.entries()) {
    if (op.type === "removed") {
      const kind = stoppedEarly && idx > lastReached ? "unreached" : "removed";
      changes.push({ kind, name: before.behaviours[op.before].name, index: op.before });
    } else if (op.type === "added") {
      changes.push({ kind: "added", name: after.behaviours[op.after].name, index: op.after });
    } else {
      const b = before.behaviours[op.before];
      const a = after.behaviours[op.after];
      pairs.push({ b, a });
      if (op.type === "reworded") changes.push({ kind: "reworded", name: a.name, previousName: b.name, index: op.after });
      // Per-behaviour outcome flips, when both runs record one: shows which behaviour broke or recovered.
      if (b.status && a.status && b.status !== a.status) {
        changes.push({ kind: a.status === "failed" ? "broken" : "fixed", name: a.name, index: op.after });
      }
    }
  }
  diff.behaviourChanges = changes;
  if (changes.some(c => c.kind === "added" || c.kind === "removed" || c.kind === "reworded")) kinds.push("behaviours");

  // When the outcome flipped, screenshots show a failure versus a pass: the outcome is the change to report.
  if (options.compareScreenshots && before.outcome === after.outcome) {
    const visuals: VisualChange[] = [];
    for (const { b, a } of pairs) visuals.push(...compareShots(b.shots, a.shots, a.name, options.screenshotThreshold));
    visuals.push(...compareShots(before.shots, after.shots, undefined, options.screenshotThreshold));
    diff.visualChanges = visuals;
    if (visuals.length > 0) kinds.push("visual");
  }

  if ((before.description ?? "") !== (after.description ?? "")) {
    diff.descriptionBefore = before.description;
    diff.descriptionAfter = after.description;
    kinds.push("described");
  }
  if (diff.tagsAdded.length || diff.tagsRemoved.length) kinds.push("tags");

  if (kinds.length === 0) return undefined;
  diff.severity = severityOf(kinds, diff);
  return diff;
}

function onlyIn(sc: ScenarioSnapshot, change: "added" | "removed"): ScenarioDiff {
  const diff: ScenarioDiff = {
    key: sc.key,
    testId: change === "added" ? sc.testId : undefined,
    feature: sc.feature,
    scenario: sc.scenario,
    file: sc.file,
    change,
    kinds: [change],
    severity: "low",
    behaviourNames: sc.behaviours.map(b => b.name),
    behaviourChanges: [],
    visualChanges: [],
    tagsAdded: [],
    tagsRemoved: [],
  };
  if (sc.project) diff.project = sc.project;
  if (change === "added") diff.outcomeAfter = sc.outcome;
  else diff.outcomeBefore = sc.outcome;
  if (!diff.testId) delete diff.testId;
  diff.severity = severityOf(diff.kinds, diff);
  return diff;
}

// ─── Public API ───────────────────────────────────────────────────────────────

export interface SnapshotDiff {
  scenarios: ScenarioDiff[];
  summary: BehaviourDiffSummary;
  diffHash: string;
}

export function diffSnapshots(baseline: BehaviourSnapshot, current: BehaviourSnapshot, opts: DiffOptions = {}): SnapshotDiff {
  const options: Required<DiffOptions> = {
    screenshotThreshold: opts.screenshotThreshold ?? 0.02,
    compareScreenshots: opts.compareScreenshots !== false,
    wasRemoved: opts.wasRemoved ?? (() => true),
  };
  const beforeByKey = new Map(baseline.scenarios.map(s => [s.key, s]));
  const afterByKey = new Map(current.scenarios.map(s => [s.key, s]));

  const results: ScenarioDiff[] = [];
  const unmatchedBefore: ScenarioSnapshot[] = [];
  const unmatchedAfter: ScenarioSnapshot[] = [];
  let unchanged = 0;

  for (const after of current.scenarios) {
    const before = beforeByKey.get(after.key);
    if (!before) { unmatchedAfter.push(after); continue; }
    const d = compareScenario(before, after, options);
    if (d) results.push(d); else unchanged++;
  }
  for (const before of baseline.scenarios) {
    if (!afterByKey.has(before.key)) unmatchedBefore.push(before);
  }

  // Pair renamed scenarios: best-scoring pairs first.
  const candidates: Array<{ b: ScenarioSnapshot; a: ScenarioSnapshot; s: number }> = [];
  for (const b of unmatchedBefore) for (const a of unmatchedAfter) {
    const s = renameScore(b, a);
    if (s >= RENAME_THRESHOLD) candidates.push({ b, a, s });
  }
  candidates.sort((x, y) => y.s - x.s);
  const pairedBefore = new Set<ScenarioSnapshot>();
  const pairedAfter = new Set<ScenarioSnapshot>();
  for (const c of candidates) {
    if (pairedBefore.has(c.b) || pairedAfter.has(c.a)) continue;
    pairedBefore.add(c.b);
    pairedAfter.add(c.a);
    const d = compareScenario(c.b, c.a, options);
    if (d) results.push(d); else unchanged++;
  }
  let notRun = 0;
  for (const a of unmatchedAfter) if (!pairedAfter.has(a)) results.push(onlyIn(a, "added"));
  for (const b of unmatchedBefore) {
    if (pairedBefore.has(b)) continue;
    if (options.wasRemoved(b)) results.push(onlyIn(b, "removed"));
    else notRun++;
  }

  results.sort((x, y) =>
    SEVERITY_RANK[x.severity] - SEVERITY_RANK[y.severity]
    || x.feature.localeCompare(y.feature)
    || x.key.localeCompare(y.key));

  return { scenarios: results, summary: summarise(results, baseline, current, unchanged, notRun), diffHash: hashChanges(results) };
}

function summarise(results: ScenarioDiff[], baseline: BehaviourSnapshot, current: BehaviourSnapshot, unchanged: number, notRun: number): BehaviourDiffSummary {
  const has = (d: ScenarioDiff, k: ScenarioChangeKind) => d.kinds.includes(k);
  return {
    totalBefore: baseline.scenarios.length,
    totalAfter: current.scenarios.length,
    changedScenarios: results.length,
    unchanged,
    notRun,
    added: results.filter(d => has(d, "added")).length,
    removed: results.filter(d => has(d, "removed")).length,
    renamed: results.filter(d => has(d, "renamed")).length,
    broken: results.filter(d => has(d, "broken") || (has(d, "added") && d.outcomeAfter === "failed")).length,
    fixed: results.filter(d => has(d, "fixed")).length,
    skipped: results.filter(d => has(d, "skipped")).length,
    behaviourChanges: results.reduce((n, d) => n + d.behaviourChanges.filter(c => c.kind === "added" || c.kind === "removed" || c.kind === "reworded").length, 0),
    visualChanges: results.reduce((n, d) => n + d.visualChanges.length, 0),
    high: results.filter(d => d.severity === "high").length,
    medium: results.filter(d => d.severity === "medium").length,
    low: results.filter(d => d.severity === "low").length,
  };
}

/**
 * Hash of what changed (identities and kinds), not of how much: pixel ratios and paths
 * are left out so that re-running the same change produces the same hash.
 */
export function hashChanges(results: ScenarioDiff[]): string {
  const canonical = results
    .map(d => ({
      k: d.key,
      p: d.previousKey ?? "",
      c: d.change,
      kinds: [...d.kinds].sort(),
      b: d.behaviourChanges.map(c => `${c.kind}:${c.previousName ?? ""}>${c.name}`).sort(),
      v: d.visualChanges.map(v => `${v.behaviour ?? ""}#${v.shotIndex}`).sort(),
      t: [...d.tagsAdded.map(t => "+" + t), ...d.tagsRemoved.map(t => "-" + t)].sort(),
    }))
    .sort((a, b) => (a.k + a.p).localeCompare(b.k + b.p));
  if (canonical.length === 0) return "none";
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex").slice(0, 16);
}
