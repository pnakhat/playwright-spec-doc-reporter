import { describe, it, expect, vi, afterEach } from "vitest";
import { analyzeFailures } from "../src/ai/analysisService.js";
import type { AIProviderConfig, NormalizedTestResult } from "../src/types/index.js";

const failure = (title: string) =>
  ({ id: title, title, fullName: title, file: "a.spec.ts", status: "failed", errorMessage: "boom", steps: [], consoleLogs: [],
     artifacts: { screenshots: [], videos: [], traces: [] }, attachments: [], tags: [] }) as unknown as NormalizedTestResult;

describe("analyzeFailures rateLimitPerMinute", () => {
  afterEach(() => vi.useRealTimers());

  it("spaces provider calls 60s / rateLimitPerMinute apart", async () => {
    vi.useFakeTimers();
    const calls: number[] = [];
    const provider = {
      name: "stub",
      analyzeFailure: async () => {
        calls.push(Date.now());
        return { testName: "t", file: "a.spec.ts", summary: "s", likelyRootCause: "r", confidence: 0.5, suggestedRemediation: "x", issueCategory: "unknown" as const };
      },
    };
    const config = { provider: "custom", model: "m", rateLimitPerMinute: 2 } as AIProviderConfig;
    const run = analyzeFailures([failure("a"), failure("b"), failure("c")], config, () => provider as never);
    await vi.runAllTimersAsync();
    await run;
    expect(calls.map((t) => t - calls[0])).toEqual([0, 30_000, 60_000]);
  });
});
