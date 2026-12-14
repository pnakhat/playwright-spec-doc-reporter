import fs from "node:fs";
import path from "node:path";
import type { HistoryData, ReportData } from "../types/index.js";
import { buildGlossyHtml } from "../generator/htmlTemplate.js";
import { addApproval, DEFAULT_APPROVALS_FILE } from "./approvals.js";
import { copySnapshotWithImages, DEFAULT_BASELINE_DIR, loadSnapshotFrom } from "./baseline.js";
import { compareWithBaseline, DIFF_FILE } from "./index.js";
import { buildBehaviourDiffMarkdown } from "./markdown.js";
import { buildBehaviourSnapshot, SNAPSHOT_FILE } from "./snapshot.js";
import type { BehaviourDiffFailKind, BehaviourDiffResult, BehaviourSnapshot } from "./types.js";

// ─── Behaviour Diff CLI commands ──────────────────────────────────────────────

export const BEHAVIOUR_DIFF_HELP = `Behaviour Diff commands:
  diff <baseline> [report]      Compare a report folder (default: spec-doc-report) with a baseline
                                report folder or snapshot file; writes behaviour-diff.json and
                                updates the report's Changes tab.
      --fail-on <kinds>         Exit 1 on unapproved changes, e.g. removed,broken (or "any")
      --markdown <file>         Also write the PR comment section to this file
      --approvals <file>        Approvals file (default: spec-doc-approvals.json)
      --threshold <0-1>         Share of a screenshot that must change (default: 0.02)

  baseline save                 Save a report's behaviour snapshot and screenshots as the approved
                                baseline (commit the folder).
      --from <dir>              Report folder (default: spec-doc-report)
      --to <dir>                Baseline folder (default: spec-doc-baseline)
      --by <name>               Record who approved this baseline

  approve --by <name>           Approve the current behaviour changes (adds to spec-doc-approvals.json).
      --hash <hash>             Change-set hash to approve (default: from the report's behaviour-diff.json)
      --note <text>             Why the changes are expected
      --report <dir>            Report folder (default: spec-doc-report)
      --approvals <file>        Approvals file (default: spec-doc-approvals.json)
      --update-baseline [dir]   Also save the report as the new baseline (default: spec-doc-baseline)
`;

type Flags = Record<string, string | true>;

/** Parse "--name value" and "--flag" options; positional arguments are returned separately. */
export function parseArgs(argv: string[], booleans: string[] = []): { flags: Flags; positional: string[] } {
  const flags: Flags = {};
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) { positional.push(arg); continue; }
    const name = arg.slice(2);
    const next = argv[i + 1];
    if (booleans.includes(name) && (next === undefined || next.startsWith("--"))) { flags[name] = true; continue; }
    if (next === undefined || next.startsWith("--")) {
      if (booleans.includes(name)) { flags[name] = true; continue; }
      throw new Error(`--${name} requires a value`);
    }
    flags[name] = next;
    i++;
  }
  return { flags, positional };
}

function str(flags: Flags, name: string): string | undefined {
  const v = flags[name];
  return typeof v === "string" ? v : undefined;
}

/** A report folder's snapshot, or one rebuilt from its results.json. */
export function loadReportSnapshot(reportDir: string): BehaviourSnapshot {
  const loaded = loadSnapshotFrom(reportDir);
  if (loaded) return loaded.snapshot;
  const resultsFile = path.join(reportDir, "results.json");
  if (!fs.existsSync(resultsFile)) {
    throw new Error(`No ${SNAPSHOT_FILE} or results.json in ${reportDir}. Run the tests with the reporter first.`);
  }
  const report = JSON.parse(fs.readFileSync(resultsFile, "utf-8")) as ReportData;
  return buildBehaviourSnapshot(report.tests ?? [], { reportDirAbs: path.resolve(reportDir), reportTitle: report.title });
}

/** Re-render index.html with the diff, when the folder holds a full report. */
function updateReportHtml(reportDir: string, diff: BehaviourDiffResult): boolean {
  const resultsFile = path.join(reportDir, "results.json");
  if (!fs.existsSync(resultsFile)) return false;
  const report = JSON.parse(fs.readFileSync(resultsFile, "utf-8")) as ReportData;
  report.behaviourDiff = diff;
  let history: HistoryData | undefined;
  try {
    history = JSON.parse(fs.readFileSync(path.join(reportDir, "spec-doc-history.json"), "utf-8")) as HistoryData;
  } catch {
    history = undefined;
  }
  fs.writeFileSync(resultsFile, JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(reportDir, "index.html"), buildGlossyHtml(report, { outputDir: path.resolve(reportDir), history }));
  return true;
}

export interface CliResult {
  message: string;
  exitCode: number;
}

export function runDiffCommand(argv: string[], cwd = process.cwd()): CliResult {
  const { flags, positional } = parseArgs(argv);
  const [baselineArg, reportArg] = positional;
  if (!baselineArg) throw new Error("Usage: playwright-spec-doc-reporter diff <baseline> [report]");
  const reportDir = path.resolve(cwd, reportArg ?? "spec-doc-report");
  const baselinePath = path.resolve(cwd, baselineArg);
  const loaded = loadSnapshotFrom(baselinePath);
  if (!loaded) throw new Error(`No ${SNAPSHOT_FILE} found at ${baselineArg}.`);

  const current = loadReportSnapshot(reportDir);
  const failOn = (str(flags, "fail-on") ?? "").split(",").map(s => s.trim()).filter(Boolean) as BehaviourDiffFailKind[];
  const threshold = str(flags, "threshold");
  const diff = compareWithBaseline({
    current,
    baseline: { ...loaded, source: path.relative(cwd, baselinePath).split(path.sep).join("/") || ".", kind: "configured" },
    outputDirAbs: reportDir,
    projectRoot: cwd,
    config: {
      failOn,
      approvalsFile: str(flags, "approvals") ?? DEFAULT_APPROVALS_FILE,
      screenshotThreshold: threshold !== undefined ? Number(threshold) : undefined,
    },
  });
  fs.writeFileSync(path.join(reportDir, SNAPSHOT_FILE), JSON.stringify(current, null, 2));
  fs.writeFileSync(path.join(reportDir, DIFF_FILE), JSON.stringify(diff, null, 2));
  const markdown = buildBehaviourDiffMarkdown(diff);
  const mdFile = str(flags, "markdown");
  if (mdFile) fs.writeFileSync(path.resolve(cwd, mdFile), markdown + "\n");
  const html = updateReportHtml(reportDir, diff);

  const lines = [markdown, ""];
  lines.push(`Wrote ${path.relative(cwd, path.join(reportDir, DIFF_FILE))}${html ? " and updated index.html" : ""}.`);
  if (diff.gateFailed) lines.push(`Unapproved ${failOn.join("/")} change(s): hash ${diff.diffHash}.`);
  return { message: lines.join("\n"), exitCode: diff.gateFailed ? 1 : 0 };
}

export function runBaselineCommand(argv: string[], cwd = process.cwd()): CliResult {
  const [sub, ...rest] = argv;
  if (sub !== "save") throw new Error("Usage: playwright-spec-doc-reporter baseline save [--from dir] [--to dir] [--by name]");
  const { flags } = parseArgs(rest);
  return { message: saveBaseline(cwd, str(flags, "from") ?? "spec-doc-report", str(flags, "to") ?? DEFAULT_BASELINE_DIR, str(flags, "by")), exitCode: 0 };
}

function saveBaseline(cwd: string, from: string, to: string, by?: string): string {
  const reportDir = path.resolve(cwd, from);
  const snapshot = loadReportSnapshot(reportDir);
  const saved: BehaviourSnapshot = { ...snapshot };
  if (by) {
    saved.approvedBy = by;
    saved.approvedAt = new Date().toISOString();
  }
  const dest = path.resolve(cwd, to);
  const images = copySnapshotWithImages(saved, reportDir, dest);
  return `Saved baseline: ${saved.scenarios.length} scenario(s) and ${images} screenshot(s) in ${path.relative(cwd, dest) || "."}. Commit this folder.`;
}

export function runApproveCommand(argv: string[], cwd = process.cwd()): CliResult {
  const { flags } = parseArgs(argv, ["update-baseline"]);
  const by = str(flags, "by");
  if (!by) throw new Error('Usage: playwright-spec-doc-reporter approve --by "Your Name" [--hash <hash>] [--note <text>]');
  const reportDir = path.resolve(cwd, str(flags, "report") ?? "spec-doc-report");
  let diff: BehaviourDiffResult | undefined;
  try {
    diff = JSON.parse(fs.readFileSync(path.join(reportDir, DIFF_FILE), "utf-8")) as BehaviourDiffResult;
  } catch {
    diff = undefined;
  }
  const hash = str(flags, "hash") ?? diff?.diffHash;
  if (!hash) throw new Error(`No --hash given and no ${DIFF_FILE} in ${path.relative(cwd, reportDir) || "."}.`);
  if (diff && str(flags, "hash") && diff.diffHash !== hash) {
    console.warn(`Note: the local report's change set is ${diff.diffHash}; approving ${hash} as requested.`);
  }
  const approvalsFile = path.resolve(cwd, str(flags, "approvals") ?? DEFAULT_APPROVALS_FILE);
  const record = addApproval(approvalsFile, {
    diffHash: hash,
    approvedBy: by,
    note: str(flags, "note"),
    summary: diff && diff.diffHash === hash ? diff.summary : undefined,
  });
  const lines = [`Approved change set ${record.diffHash} as ${record.approvedBy}. Commit ${path.relative(cwd, approvalsFile)}.`];
  const update = flags["update-baseline"];
  if (update) {
    lines.push(saveBaseline(cwd, path.relative(cwd, reportDir) || ".", typeof update === "string" ? update : DEFAULT_BASELINE_DIR, by));
  }
  return { message: lines.join("\n"), exitCode: 0 };
}
