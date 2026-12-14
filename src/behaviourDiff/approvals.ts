import fs from "node:fs";
import path from "node:path";
import type { ApprovalRecord, BehaviourDiffSummary } from "./types.js";

export const DEFAULT_APPROVALS_FILE = "spec-doc-approvals.json";

export interface ApprovalsFile {
  schemaVersion: "1";
  approvals: ApprovalRecord[];
}

export function readApprovals(file: string): ApprovalsFile {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf-8")) as Partial<ApprovalsFile>;
    if (Array.isArray(parsed.approvals)) {
      return {
        schemaVersion: "1",
        approvals: parsed.approvals.filter(a => a && typeof a.diffHash === "string" && typeof a.approvedBy === "string"),
      };
    }
  } catch {
    // missing or unreadable: no approvals yet
  }
  return { schemaVersion: "1", approvals: [] };
}

export function findApproval(file: string, diffHash: string): ApprovalRecord | undefined {
  if (!diffHash || diffHash === "none") return undefined;
  const all = readApprovals(file).approvals.filter(a => a.diffHash === diffHash);
  return all[all.length - 1];
}

const SUMMARY_KEYS = ["added", "removed", "renamed", "broken", "fixed", "skipped", "behaviourChanges", "visualChanges"] as const;

/** The non-zero change counts, to keep approval records short. */
export function compactSummary(summary: Partial<BehaviourDiffSummary> | undefined): Partial<BehaviourDiffSummary> | undefined {
  if (!summary) return undefined;
  const out: Partial<BehaviourDiffSummary> = {};
  for (const k of SUMMARY_KEYS) if (summary[k]) out[k] = summary[k];
  return out;
}

export interface AddApprovalInput {
  diffHash: string;
  approvedBy: string;
  note?: string;
  summary?: Partial<BehaviourDiffSummary>;
  now?: Date;
}

/** Append an approval (replacing an earlier one for the same hash by the same person). */
export function addApproval(file: string, input: AddApprovalInput): ApprovalRecord {
  if (!input.diffHash || input.diffHash === "none") throw new Error("There are no behaviour changes to approve.");
  if (!input.approvedBy.trim()) throw new Error("An approver name is required.");
  const data = readApprovals(file);
  const record: ApprovalRecord = {
    diffHash: input.diffHash,
    approvedBy: input.approvedBy.trim(),
    approvedAt: (input.now ?? new Date()).toISOString(),
  };
  if (input.note) record.note = input.note;
  const summary = compactSummary(input.summary);
  if (summary && Object.keys(summary).length) record.summary = summary;
  data.approvals = data.approvals.filter(a => !(a.diffHash === record.diffHash && a.approvedBy === record.approvedBy));
  data.approvals.push(record);
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
  return record;
}
