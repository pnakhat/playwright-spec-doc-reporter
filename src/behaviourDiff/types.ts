// ─── Behaviour Diff: data model ───────────────────────────────────────────────
// A behaviour snapshot is the living documentation of one run, reduced to what
// is needed to compare two runs: features, scenarios, behaviours, outcomes and
// screenshot fingerprints. Two snapshots produce a BehaviourDiffResult.

export type ScenarioOutcome = "passed" | "failed" | "skipped";

export interface ShotFingerprint {
  /** Path relative to the report folder that holds the snapshot, e.g. "spec-doc-data/ab12.png". */
  path: string;
  /** sha1 of the file bytes. */
  sha1: string;
  width?: number;
  height?: number;
  /** base64 32×32 luminance grid; absent when the image could not be decoded (e.g. JPEG). */
  grid?: string;
}

export interface BehaviourEntry {
  name: string;
  /** Empty when the run does not record a per-behaviour outcome (annotation behaviours). */
  status: "passed" | "failed" | "";
  shots: ShotFingerprint[];
}

export interface ScenarioSnapshot {
  /** Stable identity: project › file › describe… › title. */
  key: string;
  testId: string;
  feature: string;
  featureDescription?: string;
  scenario: string;
  description?: string;
  file: string;
  project?: string;
  tags: string[];
  outcome: ScenarioOutcome;
  flaky: boolean;
  behaviours: BehaviourEntry[];
  /** Screenshots of the scenario that are not attached to a behaviour. */
  shots: ShotFingerprint[];
}

export interface BehaviourSnapshot {
  schemaVersion: "1";
  generatedAt: string;
  reportTitle?: string;
  branch?: string;
  commit?: string;
  /** Set when the snapshot was saved as an approved baseline. */
  approvedBy?: string;
  approvedAt?: string;
  scenarios: ScenarioSnapshot[];
}

// ─── Diff result ──────────────────────────────────────────────────────────────

export type ScenarioChangeKind =
  | "added"
  | "removed"
  | "renamed"
  | "broken"
  | "fixed"
  | "skipped"
  | "unskipped"
  | "behaviours"
  | "visual"
  | "described"
  | "tags"
  | "moved";

export type Severity = "high" | "medium" | "low";

export interface VisualChange {
  /** Behaviour the screenshot belongs to; absent for scenario-level screenshots. */
  behaviour?: string;
  shotIndex: number;
  /** Paths relative to the current report folder. beforePath is set when the baseline image was available. */
  beforePath?: string;
  afterPath?: string;
  /** Share of the 32×32 grid that changed (0–1). 1 when compared by file hash only. */
  changedRatio: number;
  /** Changed cell indexes in the 32×32 grid, for the heatmap overlay. */
  changedCells: number[];
  grid: number;
  method: "fingerprint" | "hash";
  sizeBefore?: { width: number; height: number };
  sizeAfter?: { width: number; height: number };
}

export interface BehaviourChange {
  /** "unreached": the scenario now fails before this behaviour, so it did not run (not a removal). */
  kind: "added" | "removed" | "reworded" | "broken" | "fixed" | "unreached";
  name: string;
  /** Previous wording, for "reworded". */
  previousName?: string;
  /** Position in the current scenario (or in the baseline for "removed"). */
  index: number;
}

export interface ScenarioDiff {
  key: string;
  previousKey?: string;
  testId?: string;
  feature: string;
  previousFeature?: string;
  scenario: string;
  previousScenario?: string;
  file: string;
  project?: string;
  change: "added" | "removed" | "changed";
  kinds: ScenarioChangeKind[];
  severity: Severity;
  outcomeBefore?: ScenarioOutcome;
  outcomeAfter?: ScenarioOutcome;
  /** Behaviours of the scenario as it is now (or was, for removed scenarios). */
  behaviourNames: string[];
  behaviourChanges: BehaviourChange[];
  visualChanges: VisualChange[];
  descriptionBefore?: string;
  descriptionAfter?: string;
  tagsAdded: string[];
  tagsRemoved: string[];
}

export interface BehaviourDiffSummary {
  totalBefore: number;
  totalAfter: number;
  changedScenarios: number;
  unchanged: number;
  /** Baseline scenarios left out because this run did not include their file (or was filtered with --grep). */
  notRun: number;
  added: number;
  removed: number;
  renamed: number;
  broken: number;
  fixed: number;
  skipped: number;
  behaviourChanges: number;
  visualChanges: number;
  high: number;
  medium: number;
  low: number;
}

export interface ApprovalRecord {
  diffHash: string;
  approvedBy: string;
  approvedAt: string;
  note?: string;
  summary?: Partial<BehaviourDiffSummary>;
}

export interface BehaviourDiffResult {
  schemaVersion: "1";
  generatedAt: string;
  baseline: {
    /** Where the baseline came from: a path, "previous run", or "none". */
    source: string;
    kind: "configured" | "committed" | "previous" | "none";
    generatedAt?: string;
    branch?: string;
    commit?: string;
    approvedBy?: string;
    approvedAt?: string;
  };
  current: { generatedAt: string; branch?: string; commit?: string };
  summary: BehaviourDiffSummary;
  scenarios: ScenarioDiff[];
  /** Hash of the change set (not of noise such as exact pixel ratios). Approvals refer to it. */
  diffHash: string;
  approved: boolean;
  approval?: ApprovalRecord;
  /** Kinds configured in `failOn`, so the report and PR comment can explain a failed gate. */
  failOn: string[];
  gateFailed: boolean;
}

export type BehaviourDiffFailKind = ScenarioChangeKind | "any";

export interface BehaviourDiffConfig {
  /** Turn Behaviour Diff on. Default: false */
  enabled: boolean;
  /**
   * What to compare against:
   * - a path to a report folder (containing behaviour-snapshot.json) or to a snapshot JSON file,
   * - "previous" — the previous run in the same output folder,
   * - unset — $SPEC_DOC_BASELINE, then a committed `spec-doc-baseline/` folder, then the previous run.
   */
  baseline?: string;
  /** Folder used by `baseline save` and as the committed baseline. Default: "spec-doc-baseline" */
  baselineDir?: string;
  /** Approvals file, relative to the project root. Default: "spec-doc-approvals.json" */
  approvalsFile?: string;
  /** Share of the screenshot (0–1) that must change to report a visual change. Default: 0.02 */
  screenshotThreshold?: number;
  /** Compare screenshots at all. Default: true */
  compareScreenshots?: boolean;
  /**
   * Fail the run when unapproved changes of these kinds are found, e.g. ["removed", "broken"].
   * "any" fails on every change. Default: [] (never fails the run).
   */
  failOn?: BehaviourDiffFailKind[];
  /** Maximum scenarios listed in the PR comment. Default: 20 */
  maxInComment?: number;
}
