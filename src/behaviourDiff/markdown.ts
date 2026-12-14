import type { BehaviourDiffResult, ScenarioDiff } from "./types.js";

// ─── Markdown for PR comments and the GitHub job summary ──────────────────────

const KIND_LABEL: Record<string, string> = {
  added: "🆕 New",
  removed: "🗑️ Removed",
  renamed: "✏️ Renamed",
  broken: "💥 Broken",
  fixed: "✅ Fixed",
  skipped: "⏸️ Now skipped",
  unskipped: "▶️ No longer skipped",
  behaviours: "🔀 Behaviours changed",
  visual: "🖼️ Looks different",
  described: "📝 Description changed",
  tags: "🏷️ Tags changed",
  moved: "📦 Moved feature",
};

function md(text: string): string {
  return text.replace(/([\\`*_[\]<>|])/g, "\\$1");
}

function scenarioLine(d: ScenarioDiff): string {
  const kinds = d.kinds.map(k => KIND_LABEL[k] ?? k);
  if (d.change === "added" && d.outcomeAfter === "failed") kinds.push(KIND_LABEL.broken);
  const name = d.previousScenario
    ? `**${md(d.scenario)}** _(was “${md(d.previousScenario)}”)_`
    : `**${md(d.scenario)}**`;
  const project = d.project ? ` \`${md(d.project)}\`` : "";
  const lines = [`- ${name}${project} — ${kinds.join(" · ")}`];
  if (d.change === "removed" && d.outcomeBefore !== "skipped") {
    lines.push(`  - ⚠️ No test covers this behaviour any more`);
  }
  for (const c of d.behaviourChanges.slice(0, 6)) {
    if (c.kind === "added") lines.push(`  - ➕ ${md(c.name)}`);
    else if (c.kind === "removed") lines.push(`  - ➖ ~~${md(c.name)}~~`);
    else if (c.kind === "reworded") lines.push(`  - ✏️ ~~${md(c.previousName ?? "")}~~ → ${md(c.name)}`);
    else if (c.kind === "broken") lines.push(`  - 💥 ${md(c.name)} now fails`);
    else if (c.kind === "fixed") lines.push(`  - ✅ ${md(c.name)} passes again`);
    else if (c.kind === "unreached") lines.push(`  - ⏹️ ${md(c.name)} not reached (the test stopped earlier)`);
  }
  if (d.behaviourChanges.length > 6) lines.push(`  - …and ${d.behaviourChanges.length - 6} more`);
  for (const v of d.visualChanges.slice(0, 3)) {
    const where = v.behaviour ? `“${md(v.behaviour)}”` : "scenario screenshot";
    const amount = v.method === "hash" ? "image differs" : `${Math.max(1, Math.round(v.changedRatio * 100))}% of the screen changed`;
    lines.push(`  - 🖼️ ${where}: ${amount}`);
  }
  return lines.join("\n");
}

export interface BehaviourDiffMarkdownOptions {
  maxScenarios?: number;
  artifactUrl?: string;
}

export function buildBehaviourDiffMarkdown(diff: BehaviourDiffResult, options: BehaviourDiffMarkdownOptions = {}): string {
  const s = diff.summary;
  const header = "### 🔀 Behaviour changes";
  if (diff.baseline.kind === "none") {
    return `${header}\n\nNo baseline yet: this run's behaviour snapshot will be the baseline for the next comparison.`;
  }
  const against = diff.baseline.kind === "previous"
    ? "the previous run"
    : `\`${md(diff.baseline.source)}\`${diff.baseline.branch ? ` (${md(diff.baseline.branch)}${diff.baseline.commit ? ` @ ${diff.baseline.commit}` : ""})` : ""}`;

  if (diff.scenarios.length === 0) {
    return `${header}\n\nNo behaviour changes compared with ${against}: ${s.unchanged} scenario(s) unchanged.`;
  }

  const counts = [
    s.broken && `💥 ${s.broken} broken`,
    s.removed && `🗑️ ${s.removed} removed`,
    s.skipped && `⏸️ ${s.skipped} now skipped`,
    s.added && `🆕 ${s.added} new`,
    s.renamed && `✏️ ${s.renamed} renamed`,
    s.behaviourChanges && `🔀 ${s.behaviourChanges} behaviour edit(s)`,
    s.visualChanges && `🖼️ ${s.visualChanges} visual change(s)`,
    s.fixed && `✅ ${s.fixed} fixed`,
  ].filter(Boolean).join(" · ");

  let status: string;
  if (diff.approved && diff.approval) {
    status = `✅ **Approved** by ${md(diff.approval.approvedBy)} on ${diff.approval.approvedAt.slice(0, 10)}${diff.approval.note ? `: “${md(diff.approval.note)}”` : ""}`;
  } else if (diff.gateFailed) {
    status = `❌ **Approval required** (the run fails on ${diff.failOn.map(k => `\`${k}\``).join(", ")} changes until they are approved)`;
  } else {
    status = "⏳ **Awaiting review**";
  }

  const max = options.maxScenarios ?? 20;
  const byFeature = new Map<string, ScenarioDiff[]>();
  for (const d of diff.scenarios.slice(0, max)) {
    const list = byFeature.get(d.feature) ?? [];
    list.push(d);
    byFeature.set(d.feature, list);
  }
  const sections: string[] = [];
  for (const [feature, list] of byFeature) {
    sections.push(`**${md(feature)}**\n${list.map(scenarioLine).join("\n")}`);
  }
  if (diff.scenarios.length > max) sections.push(`_…and ${diff.scenarios.length - max} more changed scenario(s)._`);

  const approve = diff.approved
    ? ""
    : `\n\n<sub>To approve, open the **Changes** tab of the report, or run \`npx playwright-spec-doc-reporter approve --by "Your Name" --hash ${diff.diffHash}\` and commit \`spec-doc-approvals.json\`.</sub>`;
  const link = options.artifactUrl ? `\n\n[Review the changes with screenshots →](${options.artifactUrl}#/changes)` : "";
  const notRun = s.notRun ? `\n\n<sub>${s.notRun} baseline scenario(s) were not part of this run and are not compared.</sub>` : "";

  return `${header}\n\nCompared with ${against}: ${counts}\n\n${status}\n\n${sections.join("\n\n")}${link}${notRun}${approve}`;
}
