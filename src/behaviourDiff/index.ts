import fs from "node:fs";
import path from "node:path";
import type { NormalizedTestResult } from "../types/index.js";
import { DEFAULT_APPROVALS_FILE, findApproval } from "./approvals.js";
import { importBaselineImage, resolveBaseline, type LoadedBaseline } from "./baseline.js";
import { diffSnapshots } from "./diff.js";
import { buildBehaviourSnapshot, SNAPSHOT_FILE } from "./snapshot.js";
import type {
  BehaviourDiffConfig,
  BehaviourDiffResult,
  BehaviourDiffSummary,
  BehaviourSnapshot,
  ScenarioDiff,
  ScenarioSnapshot,
} from "./types.js";

export * from "./types.js";
export { buildBehaviourSnapshot, scenarioKey, featureName, SNAPSHOT_FILE } from "./snapshot.js";
export { diffSnapshots, diffBehaviourLists, similarity, hashChanges } from "./diff.js";
export { resolveBaseline, loadSnapshotFrom, preservePreviousRun, copySnapshotWithImages, PREVIOUS_DIR, DEFAULT_BASELINE_DIR } from "./baseline.js";
export { addApproval, findApproval, readApprovals, DEFAULT_APPROVALS_FILE } from "./approvals.js";
export { buildBehaviourDiffMarkdown } from "./markdown.js";
export { decodePng, fingerprintImage, compareFingerprints } from "./png.js";

export const DIFF_FILE = "behaviour-diff.json";

const EMPTY_SUMMARY: BehaviourDiffSummary = {
  totalBefore: 0, totalAfter: 0, changedScenarios: 0, unchanged: 0, notRun: 0,
  added: 0, removed: 0, renamed: 0, broken: 0, fixed: 0, skipped: 0,
  behaviourChanges: 0, visualChanges: 0, high: 0, medium: 0, low: 0,
};

export function gateTriggered(scenarios: ScenarioDiff[], failOn: string[]): boolean {
  if (failOn.length === 0) return false;
  if (failOn.includes("any")) return scenarios.length > 0;
  return scenarios.some(d =>
    d.kinds.some(k => failOn.includes(k))
    || (failOn.includes("broken") && d.change === "added" && d.outcomeAfter === "failed"));
}

export interface CompareOptions {
  current: BehaviourSnapshot;
  baseline?: LoadedBaseline;
  /** Report folder the result's image paths are relative to (baseline images are copied into it). */
  outputDirAbs: string;
  projectRoot: string;
  config: Partial<BehaviourDiffConfig>;
  /** The run was filtered (--grep, --project…): missing scenarios are "not run", not "removed". */
  filteredRun?: boolean;
}

/** Compare a snapshot with a baseline and attach approval and gate status. Pure apart from copying images. */
export function compareWithBaseline(options: CompareOptions): BehaviourDiffResult {
  const { current, baseline, config } = options;
  const failOn = (config.failOn ?? []).map(String);
  const currentMeta = { generatedAt: current.generatedAt, branch: current.branch, commit: current.commit };

  if (!baseline) {
    return {
      schemaVersion: "1",
      generatedAt: new Date().toISOString(),
      baseline: { source: "none", kind: "none" },
      current: currentMeta,
      summary: { ...EMPTY_SUMMARY, totalAfter: current.scenarios.length },
      scenarios: [],
      diffHash: "none",
      approved: false,
      failOn,
      gateFailed: false,
    };
  }

  // A baseline scenario missing from this run counts as removed only if its file was part of the
  // run, or the file is gone. Running one spec file must not report the others as removed.
  const runFiles = new Set(current.scenarios.map(s => s.file));
  const runProjects = new Set(current.scenarios.map(s => s.project ?? ""));
  const wasRemoved = (s: ScenarioSnapshot): boolean => {
    if (options.filteredRun) return false;
    // A project left out of this run (--project) did not lose its tests.
    if (!runProjects.has(s.project ?? "")) return false;
    if (runFiles.has(s.file)) return true;
    return !s.file || (!fs.existsSync(path.resolve(options.projectRoot, s.file)) && !fs.existsSync(path.resolve(s.file)));
  };

  const result = diffSnapshots(baseline.snapshot, current, {
    screenshotThreshold: config.screenshotThreshold,
    compareScreenshots: config.compareScreenshots,
    wasRemoved,
  });

  // Point "before" images at copies inside this report, or drop them if the baseline has no image.
  const shaByPath = new Map<string, string>();
  for (const sc of baseline.snapshot.scenarios) {
    for (const s of sc.shots) shaByPath.set(s.path, s.sha1);
    for (const b of sc.behaviours) for (const s of b.shots) shaByPath.set(s.path, s.sha1);
  }
  for (const d of result.scenarios) {
    for (const v of d.visualChanges) {
      const sha1 = v.beforePath ? shaByPath.get(v.beforePath) : undefined;
      v.beforePath = v.beforePath && sha1 ? importBaselineImage(baseline.dir, v.beforePath, sha1, options.outputDirAbs) : undefined;
      if (!v.beforePath) delete v.beforePath;
    }
  }

  const approvalsFile = path.resolve(options.projectRoot, config.approvalsFile ?? DEFAULT_APPROVALS_FILE);
  const approval = findApproval(approvalsFile, result.diffHash);
  const triggered = gateTriggered(result.scenarios, failOn);

  const diff: BehaviourDiffResult = {
    schemaVersion: "1",
    generatedAt: new Date().toISOString(),
    baseline: {
      source: baseline.source,
      kind: baseline.kind,
      generatedAt: baseline.snapshot.generatedAt,
      branch: baseline.snapshot.branch,
      commit: baseline.snapshot.commit,
      approvedBy: baseline.snapshot.approvedBy,
      approvedAt: baseline.snapshot.approvedAt,
    },
    current: currentMeta,
    summary: result.summary,
    scenarios: result.scenarios,
    diffHash: result.diffHash,
    approved: !!approval,
    failOn,
    gateFailed: triggered && !approval,
  };
  if (approval) diff.approval = approval;
  return diff;
}

export interface RunBehaviourDiffOptions {
  tests: NormalizedTestResult[];
  config: BehaviourDiffConfig;
  projectRoot: string;
  outputDirAbs: string;
  reportTitle?: string;
  branch?: string;
  commit?: string;
  filteredRun?: boolean;
}

/**
 * Build this run's behaviour snapshot, compare it with the baseline and write
 * behaviour-snapshot.json and behaviour-diff.json into the report folder.
 */
export function runBehaviourDiff(options: RunBehaviourDiffOptions): { snapshot: BehaviourSnapshot; diff: BehaviourDiffResult } {
  const { config } = options;
  const snapshot = buildBehaviourSnapshot(options.tests, {
    reportDirAbs: options.outputDirAbs,
    reportTitle: options.reportTitle,
    fingerprints: config.compareScreenshots !== false,
    branch: options.branch,
    commit: options.commit,
  });
  const baseline = resolveBaseline({
    projectRoot: options.projectRoot,
    outputDirAbs: options.outputDirAbs,
    baseline: config.baseline,
    baselineDir: config.baselineDir,
  });
  const diff = compareWithBaseline({
    current: snapshot,
    baseline,
    outputDirAbs: options.outputDirAbs,
    projectRoot: options.projectRoot,
    config,
    filteredRun: options.filteredRun,
  });
  fs.mkdirSync(options.outputDirAbs, { recursive: true });
  fs.writeFileSync(path.join(options.outputDirAbs, SNAPSHOT_FILE), JSON.stringify(snapshot, null, 2));
  fs.writeFileSync(path.join(options.outputDirAbs, DIFF_FILE), JSON.stringify(diff, null, 2));
  return { snapshot, diff };
}
