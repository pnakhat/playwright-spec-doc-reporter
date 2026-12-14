import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import type { NormalizedTestResult } from "../types/index.js";
import { decodePng, fingerprintImage } from "./png.js";
import type { BehaviourEntry, BehaviourSnapshot, ScenarioOutcome, ScenarioSnapshot, ShotFingerprint } from "./types.js";

export const SNAPSHOT_FILE = "behaviour-snapshot.json";

const SPEC_FILE_RE = /\.(spec|test)\.(ts|js|mjs|cjs|tsx|jsx)$/;

/** Display path of a test: titlePath without the empty root and project segments. */
export function scenarioKey(test: Pick<NormalizedTestResult, "fullName">): string {
  return test.fullName.split(" › ").map(p => p.trim()).filter(Boolean).join(" › ");
}

/**
 * Feature name, using the same rule as the Docs tab (buildBddHierarchy / extractFeatureName
 * in scriptUtils.ts), so the diff and the documentation group scenarios identically.
 */
export function featureName(test: Pick<NormalizedTestResult, "fullName" | "suite" | "file" | "featureMeta">): string {
  if (test.featureMeta?.name) return test.featureMeta.name;
  const parts = (test.fullName || "").split(" › ").filter(Boolean);
  if (parts.length > 2) {
    const middle = parts.slice(1, -1);
    if (middle.length > 0 && SPEC_FILE_RE.test(middle[0])) {
      const fileName = middle[0].split("/").pop()!.replace(SPEC_FILE_RE, "");
      return middle.length > 1 ? middle.slice(1).join(" > ") : fileName;
    }
    return middle.join(" > ");
  }
  if (test.suite) return test.suite;
  return (test.file || "unknown").split("/").pop()!.replace(SPEC_FILE_RE, "");
}

export function scenarioOutcome(test: Pick<NormalizedTestResult, "status">): ScenarioOutcome {
  if (test.status === "passed" || test.status === "flaky") return "passed";
  if (test.status === "skipped") return "skipped";
  return "failed";
}

class ShotReader {
  private readonly cache = new Map<string, ShotFingerprint | undefined>();
  constructor(private readonly reportDirAbs: string, private readonly decode: boolean) {}

  read(relPath: string): ShotFingerprint | undefined {
    if (!relPath || /^https?:\/\//.test(relPath)) return undefined;
    if (this.cache.has(relPath)) return this.cache.get(relPath);
    let result: ShotFingerprint | undefined;
    try {
      const abs = path.isAbsolute(relPath) ? relPath : path.resolve(this.reportDirAbs, relPath);
      const bytes = fs.readFileSync(abs);
      const portable = path.isAbsolute(relPath)
        ? path.relative(this.reportDirAbs, relPath).split(path.sep).join("/")
        : relPath;
      result = { path: portable, sha1: createHash("sha1").update(bytes).digest("hex") };
      if (this.decode) {
        const img = decodePng(bytes);
        if (img) {
          result.width = img.width;
          result.height = img.height;
          result.grid = fingerprintImage(img);
        }
      }
    } catch {
      result = undefined;
    }
    this.cache.set(relPath, result);
    return result;
  }
}

/**
 * Behaviours as the Docs tab shows them: addBehaviour() annotations, else test.step() titles,
 * else every recorded step. Each keeps the screenshots attached to it.
 */
function behavioursOf(test: NormalizedTestResult, shots: ShotReader): { behaviours: BehaviourEntry[]; used: Set<string> } {
  const used = new Set<string>();
  if (test.behaviours && test.behaviours.length > 0) {
    const status = test.status === "passed" || test.status === "flaky" ? "passed" : "";
    return { behaviours: test.behaviours.map(name => ({ name: String(name), status, shots: [] })), used };
  }
  const raw = (test.steps || []).filter(s => s.title);
  const hasNamed = raw.some(s => s.category === "test.step");
  const behaviours: BehaviourEntry[] = [];
  const addShots = (target: BehaviourEntry, paths: string[]) => {
    for (const p of paths) {
      if (used.has(p)) continue;
      const fp = shots.read(p);
      if (fp) { target.shots.push(fp); used.add(p); }
    }
  };
  // Steps are flattened depth-first, so actions inside a test.step() follow it: their screenshots
  // (and the end-of-test screenshot, placed on the last step) belong to the enclosing behaviour.
  let current: BehaviourEntry | undefined;
  for (const step of raw) {
    const failed = !!step.error || step.status === "failed";
    if (!hasNamed || step.category === "test.step") {
      current = { name: step.title, status: failed ? "failed" : "passed", shots: [] };
      behaviours.push(current);
    } else if (current && failed) {
      current.status = "failed";
    }
    if (current) addShots(current, step.screenshots || []);
  }
  return { behaviours, used };
}

export interface BuildSnapshotOptions {
  /** Absolute path of the report folder the test artifact paths are relative to. */
  reportDirAbs: string;
  reportTitle?: string;
  /** Decode PNGs and store fingerprints. Default: true */
  fingerprints?: boolean;
  branch?: string;
  commit?: string;
}

export function buildBehaviourSnapshot(tests: NormalizedTestResult[], options: BuildSnapshotOptions): BehaviourSnapshot {
  const reader = new ShotReader(options.reportDirAbs, options.fingerprints !== false);
  const scenarios: ScenarioSnapshot[] = tests.map(test => {
    const { behaviours, used } = behavioursOf(test, reader);
    const scenarioShots: ShotFingerprint[] = [];
    const seen = new Set<string>(used);
    for (const p of test.artifacts?.screenshots || []) {
      if (seen.has(p)) continue;
      seen.add(p);
      const fp = reader.read(p);
      if (fp) scenarioShots.push(fp);
    }
    const snapshot: ScenarioSnapshot = {
      key: scenarioKey(test),
      testId: test.id,
      feature: featureName(test),
      scenario: test.title || scenarioKey(test),
      file: (test.file || "").split(path.sep).join("/"),
      tags: [...(test.tags || [])].sort(),
      outcome: scenarioOutcome(test),
      flaky: test.flaky === true || test.status === "flaky",
      behaviours,
      shots: scenarioShots,
    };
    if (test.featureMeta?.description) snapshot.featureDescription = test.featureMeta.description;
    if (test.scenarioDescription) snapshot.description = test.scenarioDescription;
    if (test.projectName) snapshot.project = test.projectName;
    return snapshot;
  });
  scenarios.sort((a, b) => a.key.localeCompare(b.key));
  const snapshot: BehaviourSnapshot = {
    schemaVersion: "1",
    generatedAt: new Date().toISOString(),
    scenarios,
  };
  if (options.reportTitle) snapshot.reportTitle = options.reportTitle;
  if (options.branch) snapshot.branch = options.branch;
  if (options.commit) snapshot.commit = options.commit;
  return snapshot;
}

/** Every image path a snapshot refers to. */
export function snapshotImagePaths(snapshot: BehaviourSnapshot): string[] {
  const paths = new Set<string>();
  for (const sc of snapshot.scenarios) {
    for (const s of sc.shots) paths.add(s.path);
    for (const b of sc.behaviours) for (const s of b.shots) paths.add(s.path);
  }
  return [...paths];
}

export function isBehaviourSnapshot(value: unknown): value is BehaviourSnapshot {
  return !!value && typeof value === "object"
    && (value as BehaviourSnapshot).schemaVersion === "1"
    && Array.isArray((value as BehaviourSnapshot).scenarios);
}
