// JUnit XML export: the format CI systems (GitLab, Jenkins, Azure DevOps) and test managers
// (Xray, Zephyr, TestRail) import. Tests tagged with a Jira key (@PROJ-123) carry an Xray
// `requirements` property, so Xray's JUnit import links them to that issue.
import { extractIssueKeys } from "./jira/index.js";
import type { NormalizedTestResult } from "./types/index.js";

const xml = (s: unknown) =>
  String(s ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const seconds = (ms: number) => (ms / 1000).toFixed(3);

function testcase(t: NormalizedTestResult): string {
  const props: [string, string][] = [];
  if (t.tags.length) props.push(["tags", t.tags.join(",")]);
  const keys = extractIssueKeys(t.tags);
  if (keys.length) props.push(["requirements", keys.join(",")]);
  if (t.flaky) props.push(["flaky", "true"]);
  if (t.projectName) props.push(["project", t.projectName]);

  const body: string[] = [];
  if (props.length) body.push(`<properties>${props.map(([n, v]) => `<property name="${xml(n)}" value="${xml(v)}"/>`).join("")}</properties>`);
  if (t.status === "failed" || t.status === "timedOut" || t.status === "interrupted") {
    const message = (t.errorMessage ?? t.status).split("\n")[0];
    body.push(`<failure message="${xml(message)}" type="${t.status}">${xml(t.stackTrace ?? t.errorMessage ?? "")}</failure>`);
  } else if (t.status === "skipped") {
    body.push("<skipped/>");
  }
  const out = t.consoleLogs.filter((l) => l.stream === "stdout").map((l) => l.message).join("");
  const err = t.consoleLogs.filter((l) => l.stream === "stderr").map((l) => l.message).join("");
  if (out) body.push(`<system-out>${xml(out)}</system-out>`);
  if (err) body.push(`<system-err>${xml(err)}</system-err>`);

  const attrs = `name="${xml(t.fullName)}" classname="${xml(t.file)}" time="${seconds(t.durationMs)}"`;
  return body.length ? `    <testcase ${attrs}>\n      ${body.join("\n      ")}\n    </testcase>` : `    <testcase ${attrs}/>`;
}

export function buildJUnitXml(tests: NormalizedTestResult[], title: string, startedAt?: string): string {
  const byFile = new Map<string, NormalizedTestResult[]>();
  for (const t of tests) byFile.set(t.file, [...(byFile.get(t.file) ?? []), t]);

  const count = (list: NormalizedTestResult[]) => ({
    tests: list.length,
    failures: list.filter((t) => t.status === "failed" || t.status === "timedOut" || t.status === "interrupted").length,
    skipped: list.filter((t) => t.status === "skipped").length,
    time: seconds(list.reduce((sum, t) => sum + t.durationMs, 0)),
  });

  const suites = [...byFile.entries()].map(([file, list]) => {
    const c = count(list);
    return `  <testsuite name="${xml(file)}" tests="${c.tests}" failures="${c.failures}" errors="0" skipped="${c.skipped}" time="${c.time}"${startedAt ? ` timestamp="${xml(startedAt)}"` : ""}>\n${list.map(testcase).join("\n")}\n  </testsuite>`;
  });
  const all = count(tests);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="${xml(title)}" tests="${all.tests}" failures="${all.failures}" errors="0" skipped="${all.skipped}" time="${all.time}">\n${suites.join("\n")}\n</testsuites>\n`;
}
