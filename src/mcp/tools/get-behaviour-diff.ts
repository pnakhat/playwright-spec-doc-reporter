import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { McpToolError, ERR_ARTIFACT_NOT_FOUND, ERR_INVALID_ARGS } from "../types.js";
import type { McpTool } from "../types.js";
import type { BehaviourDiffResult, ScenarioDiff } from "../../behaviourDiff/types.js";

export const BEHAVIOUR_DIFF_FILE = "behaviour-diff.json";

const KINDS = [
  "added", "removed", "renamed", "broken", "fixed", "skipped", "unskipped",
  "behaviours", "visual", "described", "tags", "moved",
] as const;

const InputSchema = z
  .object({
    severity: z.enum(["high", "medium", "low"]).optional(),
    kind: z.enum(KINDS).optional(),
    feature: z.string().optional(),
    limit: z.number().int().positive().max(500).optional(),
    outputDir: z.string().optional(),
  })
  .strict();

export interface BehaviourDiffToolResult extends Omit<BehaviourDiffResult, "scenarios"> {
  returned: number;
  /** Visual changes keep their paths and ratio; the per-cell heatmap data is left out. */
  scenarios: Array<Omit<ScenarioDiff, "visualChanges"> & {
    visualChanges: Array<Omit<ScenarioDiff["visualChanges"][number], "changedCells">>;
  }>;
}

export function getBehaviourDiffTool(outputDir: string): McpTool<BehaviourDiffToolResult> {
  return {
    name: "get_behaviour_diff",
    description:
      "Returns what changed in the product's behaviour compared with the baseline run: scenarios added, removed, renamed, " +
      "newly broken or fixed, behaviours added/removed/reworded, and screenshots that look different. Includes the change-set " +
      "hash and whether it has been approved. Filter by severity, kind or feature.",
    inputSchema: {
      type: "object",
      properties: {
        severity: { type: "string", enum: ["high", "medium", "low"], description: "Only scenarios of this severity." },
        kind: { type: "string", enum: [...KINDS], description: "Only scenarios with this kind of change." },
        feature: { type: "string", description: "Only scenarios whose feature name contains this text (case-insensitive)." },
        limit: { type: "number", description: "Maximum scenarios to return. Default: 50." },
        outputDir: { type: "string", description: "Ignored — the server uses its configured outputDir." },
      },
      additionalProperties: false,
    },
    async execute(args: unknown): Promise<BehaviourDiffToolResult> {
      const parsed = InputSchema.safeParse(args ?? {});
      if (!parsed.success) throw new McpToolError(ERR_INVALID_ARGS, parsed.error.message);
      const file = path.join(outputDir, BEHAVIOUR_DIFF_FILE);
      if (!fs.existsSync(file)) {
        throw new McpToolError(
          ERR_ARTIFACT_NOT_FOUND,
          `${BEHAVIOUR_DIFF_FILE} not found in ${outputDir}. Enable behaviourDiff in the reporter config, or run "playwright-spec-doc-reporter diff <baseline>".`,
        );
      }
      let diff: BehaviourDiffResult;
      try {
        diff = JSON.parse(fs.readFileSync(file, "utf8")) as BehaviourDiffResult;
      } catch (err) {
        throw new McpToolError(ERR_ARTIFACT_NOT_FOUND, `Failed to parse ${BEHAVIOUR_DIFF_FILE}: ${(err as Error).message}`);
      }
      const { severity, kind, feature, limit = 50 } = parsed.data;
      const needle = feature?.toLowerCase();
      const matching = (diff.scenarios ?? []).filter(d =>
        (!severity || d.severity === severity)
        && (!kind || d.kinds.includes(kind))
        && (!needle || d.feature.toLowerCase().includes(needle)));
      const scenarios = matching.slice(0, limit).map(d => ({
        ...d,
        visualChanges: d.visualChanges.map(({ changedCells: _cells, ...rest }) => rest),
      }));
      const { scenarios: _all, ...rest } = diff;
      return { ...rest, returned: scenarios.length, scenarios };
    },
  };
}
