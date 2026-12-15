import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateReport } from "../src/generator/reportGenerator.js";
import { writePrComment } from "../src/prComment/generator.js";
import { toReportSummary } from "../src/utils/report.js";

describe("Azure DevOps run metadata", () => {
  let outputDir: string;

  beforeEach(() => {
    outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "azure-ci-"));
    for (const key of [
      "BRANCH_NAME", "GIT_BRANCH", "GIT_COMMIT", "GITHUB_HEAD_REF", "GITHUB_REF_NAME",
      "GITHUB_SHA", "GITHUB_RUN_NUMBER", "CI_COMMIT_BRANCH", "CI_COMMIT_SHA", "CI_PIPELINE_IID",
    ]) vi.stubEnv(key, undefined);
    vi.stubEnv("BUILD_SOURCEBRANCHNAME", "azure-feature");
    vi.stubEnv("BUILD_SOURCEVERSION", "abcdef0123456789");
    vi.stubEnv("BUILD_BUILDNUMBER", "20261215.3");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(outputDir, { recursive: true, force: true });
  });

  it("includes the branch, short SHA and build number in PR comments", async () => {
    await writePrComment([], toReportSummary([]), [], { outputDir, prComment: { enabled: true } });
    const comment = fs.readFileSync(path.join(outputDir, "pr-comment.md"), "utf8");
    expect(comment).toContain("`azure-feature`");
    expect(comment).toContain("`abcdef01`");
    expect(comment).toContain("Run #20261215.3");
  });

  it("records the branch and short SHA in history", async () => {
    await generateReport([], [], [], { outputDir });
    const history = JSON.parse(fs.readFileSync(path.join(outputDir, "spec-doc-history.json"), "utf8"));
    expect(history.runs[0]).toMatchObject({ branch: "azure-feature", commit: "abcdef01" });
  });

  it("prefers explicit branch and commit overrides", async () => {
    vi.stubEnv("BRANCH_NAME", "manual");
    vi.stubEnv("GIT_COMMIT", "1234567890");
    await writePrComment([], toReportSummary([]), [], { outputDir, prComment: { enabled: true } });
    const comment = fs.readFileSync(path.join(outputDir, "pr-comment.md"), "utf8");
    expect(comment).toContain("`manual`");
    expect(comment).toContain("`12345678`");
  });
});
