import { describe, it, expect } from "vitest";
import { createRedactor } from "../src/redact.js";

describe("createRedactor", () => {
  const redact = createRedactor([/ACME-\d{6}/], { STAGING_API_TOKEN: "s3cr3t-value-123", HOME: "/home/runner" });

  it("masks common token formats and keeps the surrounding text", () => {
    expect(redact("Authorization: Bearer abcdefghijklmnop.qrs")).toBe("Authorization: Bearer [REDACTED]");
    expect(redact("key sk-ant-api03-abcdefghijklmnopqrstuv failed")).toBe("key [REDACTED] failed");
    expect(redact("ghp_" + "a".repeat(36))).toBe("[REDACTED]");
    expect(redact("AKIAABCDEFGHIJKLMNOP")).toBe("[REDACTED]");
    expect(redact("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.abcdefghijklmnop")).toBe("[REDACTED]");
    expect(redact("goto https://admin:hunter22@example.com/login")).toBe("goto https://admin:[REDACTED]@example.com/login");
    expect(redact('fill password="hunter22" then')).toBe('fill password="[REDACTED]" then');
  });

  it("masks values of secret-looking env vars and custom patterns, not other env values", () => {
    expect(redact("token was s3cr3t-value-123 and order ACME-123456 in /home/runner")).toBe(
      "token was [REDACTED] and order [REDACTED] in /home/runner"
    );
  });

  it("walks objects: masks auth headers whole and strings inside", () => {
    expect(
      redact({ headers: { Authorization: "Token xyz", Cookie: "sid=1", accept: "json" }, body: { note: "s3cr3t-value-123" }, status: 401 })
    ).toEqual({ headers: { Authorization: "[REDACTED]", Cookie: "[REDACTED]", accept: "json" }, body: { note: "[REDACTED]" }, status: 401 });
  });

  it("leaves ordinary test output alone", () => {
    const msg = "expect(locator).toHaveText(expected)\nExpected: \"Welcome\"\nReceived: \"Login\"";
    expect(redact(msg)).toBe(msg);
    expect(redact(undefined)).toBeUndefined();
  });
});
