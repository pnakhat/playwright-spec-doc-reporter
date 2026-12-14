export { GlossyPlaywrightReporter, GlossyPlaywrightReporter as SpecDocReporter } from "./reporter/glossyReporter.js";
export type { GlossyReporterConfig as SpecDocReporterConfig } from "./types/index.js";
export { generateReport } from "./generator/reportGenerator.js";
export { buildGlossyHtml } from "./generator/htmlTemplate.js";
export type { BuildHtmlOptions } from "./generator/htmlTemplate.js";
export { analyzeFailures, resolveProvider, toAIInput } from "./ai/analysisService.js";
export { OpenAIProvider } from "./ai/providers/openaiProvider.js";
export { AnthropicProvider } from "./ai/providers/anthropicProvider.js";
export { AzureProvider } from "./ai/providers/azureProvider.js";
export { AzureClaudeProvider } from "./ai/providers/azureClaudeProvider.js";
export { createHealingPayload, createHealingPayloads, healingPayloadsToMarkdown } from "./healing/payload.js";
export { buildPrCommentMarkdown, writePrComment, writeGithubSummary } from "./prComment/generator.js";
export { buildCtrfReport } from "./ctrf.js";
export { buildJUnitXml } from "./junit.js";
export { createRedactor } from "./redact.js";
export { postJiraTestResults } from "./jira/index.js";
export { parseManualResults } from "./manual/parser.js";
export { computeFlakinessScores, flakinessLevel } from "./utils/flakiness.js";
export type { PrCommentRunMeta } from "./prComment/generator.js";
export { parseCucumberJsonReport, parseCucumberJsonReports } from "./cucumber/adapter.js";
export { isCucumberTest, extractCucumberMeta, parseGherkinStepTitle, gherkinStepCategory } from "./cucumber/cucumberDetector.js";
export { attachApiRequest, attachApiResponse, CUCUMBER_API_REQUEST_MIME, CUCUMBER_API_RESPONSE_MIME } from "./cucumber/cucumberAnnotations.js";
export type { CucumberWorldLike } from "./cucumber/cucumberAnnotations.js";
export type { CucumberTestMeta } from "./cucumber/cucumberDetector.js";
export { parseFeature, parseFeatureFileSync, clearFeatureCache } from "./cucumber/featureParser.js";
export type { ParsedFeature, ParsedScenario, ParsedFeatureStep, ParsedExamples, ParsedRule } from "./cucumber/featureParser.js";
export { enrichBddTest, readGeneratedFromHeader, clearBddEnricherCache } from "./cucumber/bddEnricher.js";
export type { BddEnrichment } from "./cucumber/bddEnricher.js";
export type {
  CucumberFeature,
  CucumberElement,
  CucumberStep,
  NormalizedCucumberScenario,
  NormalizedCucumberStep,
} from "./cucumber/types.js";
export {
  buildBehaviourSnapshot,
  diffSnapshots,
  compareWithBaseline,
  runBehaviourDiff,
  resolveBaseline,
  loadSnapshotFrom,
  copySnapshotWithImages,
  addApproval,
  findApproval,
  readApprovals,
  buildBehaviourDiffMarkdown,
} from "./behaviourDiff/index.js";
export type {
  BehaviourDiffConfig,
  BehaviourDiffResult,
  BehaviourSnapshot,
  ScenarioDiff,
  ScenarioSnapshot,
  BehaviourChange,
  VisualChange,
  ApprovalRecord,
} from "./behaviourDiff/types.js";
export type {
  AIAnalysisInput,
  AIAnalysisResult,
  AIConfig,
  AIProvider,
  AIProviderConfig,
  ApiEntry,
  CucumberConfig,
  GlossyReporterConfig,
  HealingConfig,
  HealingPayload,
  JiraConfig,
  ManualTestsConfig,
  NormalizedTestResult,
  PrCommentConfig,
  ReportData,
  ReportSummary,
  TestStatus
} from "./types/index.js";

// Default export so the bare package name works as a Playwright reporter:
//   reporter: [["playwright-spec-doc-reporter"]]
export { GlossyPlaywrightReporter as default } from "./reporter/glossyReporter.js";
