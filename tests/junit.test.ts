import { describe, it, expect } from "vitest";
import { buildJUnitXml } from "../src/junit.js";
import type { NormalizedTestResult } from "../src/types/index.js";

const base = {
  suite: "login", file: "tests/login.spec.ts", expectedStatus: "passed", flaky: false, retries: 0, retryIndex: 0,
  durationMs: 1500, attachments: [], artifacts: { screenshots: [], videos: [], traces: [] }, tags: [], consoleLogs: [], steps: [],
};
const t = (over: Partial<NormalizedTestResult>) => ({ ...base, ...over }) as NormalizedTestResult;

describe("buildJUnitXml", () => {
  const out = buildJUnitXml(
    [
      t({ id: "a", title: "logs in", fullName: "login › logs in", status: "passed", tags: ["@smoke", "@PROJ-12"], flaky: true }),
      t({ id: "b", title: "bad <pw>", fullName: "login › bad <pw>", status: "failed", errorMessage: "Expected \"x\" & got y\nmore", stackTrace: "at login.spec.ts:9",
          consoleLogs: [{ stream: "stdout", message: "hello\u001b" }] }),
      t({ id: "c", title: "later", fullName: "login › later", status: "skipped" }),
    ],
    "Run & co",
    "2026-01-01T00:00:00.000Z"
  );

  it("counts tests per file and in total", () => {
    expect(out).toContain('<testsuites name="Run &amp; co" tests="3" failures="1" errors="0" skipped="1" time="4.500">');
    expect(out).toContain('<testsuite name="tests/login.spec.ts" tests="3" failures="1" errors="0" skipped="1" time="4.500" timestamp="2026-01-01T00:00:00.000Z">');
  });

  it("links Jira-tagged tests for Xray and marks flaky ones", () => {
    expect(out).toContain('<property name="tags" value="@smoke,@PROJ-12"/><property name="requirements" value="PROJ-12"/><property name="flaky" value="true"/>');
  });

  it("writes failures, skips and output, escaped and without control characters", () => {
    expect(out).toContain('<testcase name="login › bad &lt;pw&gt;" classname="tests/login.spec.ts" time="1.500">');
    expect(out).toContain('<failure message="Expected &quot;x&quot; &amp; got y" type="failed">at login.spec.ts:9</failure>');
    expect(out).toContain("<system-out>hello</system-out>");
    expect(out).toMatch(/<testcase name="login › later"[^>]*>\s*<skipped\/>/);
  });
});
