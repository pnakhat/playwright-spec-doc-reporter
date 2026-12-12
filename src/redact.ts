/**
 * Masks secrets in captured test output before it reaches any report file, the AI provider or Jira.
 * Built-in patterns cover common token formats; the values of secret-looking environment variables
 * (…TOKEN, …SECRET, …PASSWORD, …API_KEY…) are masked wherever they appear.
 */
const MASK = "[REDACTED]";

const BUILT_IN: RegExp[] = [
  /\b(Bearer|Basic)\s+[A-Za-z0-9\-._~+/]{8,}=*/g, // Authorization header values
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, // JWT
  /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}/g, // OpenAI / Anthropic keys
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}/g, // GitHub tokens
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, // AWS access key ids
  /\bxox[abposr]-[A-Za-z0-9-]{10,}/g, // Slack tokens
  /\bAIza[0-9A-Za-z_-]{35}\b/g, // Google API keys
  /(?<=\/\/[^/\s:@]+:)[^@\s/]+(?=@)/g, // password in https://user:password@host
  /(?<=\b(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|client[_-]?secret)["']?\s*[:=]\s*["']?)[^\s"'&,;]{4,}/gi, // key=value
];

const SECRET_ENV_NAME = /TOKEN|SECRET|PASSW|API_?KEY|PRIVATE_?KEY|CREDENTIAL|AUTH/i;
const SECRET_HEADER = /^(authorization|proxy-authorization|cookie|set-cookie|x-api-key|api-key|x-auth-token)$/i;

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type Redactor = <T>(value: T) => T;

export function createRedactor(extraPatterns: RegExp[] = [], env: NodeJS.ProcessEnv = process.env): Redactor {
  const envValues = Object.entries(env)
    .filter(([name, value]) => SECRET_ENV_NAME.test(name) && value && value.length >= 8)
    .map(([, value]) => new RegExp(escapeRegExp(value as string), "g"));
  const patterns = [...envValues, ...BUILT_IN, ...extraPatterns.map((p) => new RegExp(p.source, p.flags.includes("g") ? p.flags : p.flags + "g"))];

  const text = (s: string) => patterns.reduce((out, re) => out.replace(re, (m, scheme) => (typeof scheme === "string" && /^(Bearer|Basic)$/.test(scheme) ? `${scheme} ${MASK}` : MASK)), s);

  const walk = (value: unknown): unknown => {
    if (typeof value === "string") return text(value);
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SECRET_HEADER.test(k) && v != null ? MASK : walk(v)]));
    }
    return value;
  };
  return <T>(value: T) => walk(value) as T;
}
