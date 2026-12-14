import fs from "node:fs";
import path from "node:path";
import { isBehaviourSnapshot, snapshotImagePaths, SNAPSHOT_FILE } from "./snapshot.js";
import type { BehaviourDiffResult, BehaviourSnapshot } from "./types.js";

/** Copy of the previous run, kept inside the output folder so the next run can compare against it. */
export const PREVIOUS_DIR = ".spec-doc-previous";
export const DEFAULT_BASELINE_DIR = "spec-doc-baseline";
/** Baseline screenshots shown in the report are copied here (under the per-run artifacts folder). */
export const BASELINE_ASSETS_DIR = "spec-doc-data/baseline";

export interface LoadedBaseline {
  snapshot: BehaviourSnapshot;
  /** Folder the snapshot's image paths are relative to. */
  dir: string;
  source: string;
  kind: BehaviourDiffResult["baseline"]["kind"];
}

export function readSnapshot(file: string): BehaviourSnapshot | undefined {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf-8")) as unknown;
    return isBehaviourSnapshot(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** Load a snapshot from a report/baseline folder or a snapshot JSON file. */
export function loadSnapshotFrom(location: string): { snapshot: BehaviourSnapshot; dir: string } | undefined {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(location);
  } catch {
    return undefined;
  }
  const file = stat.isDirectory() ? path.join(location, SNAPSHOT_FILE) : location;
  const snapshot = readSnapshot(file);
  return snapshot ? { snapshot, dir: path.dirname(file) } : undefined;
}

export interface ResolveBaselineOptions {
  projectRoot: string;
  outputDirAbs: string;
  /** Config value: a path, "previous", or undefined. */
  baseline?: string;
  baselineDir?: string;
  env?: NodeJS.ProcessEnv;
}

/**
 * Find the snapshot to compare against, in order: the configured path (or "previous"),
 * $SPEC_DOC_BASELINE, a committed baseline folder, the previous run.
 */
export function resolveBaseline(options: ResolveBaselineOptions): LoadedBaseline | undefined {
  const env = options.env ?? process.env;
  const fromPath = (p: string, kind: LoadedBaseline["kind"]): LoadedBaseline | undefined => {
    const abs = path.resolve(options.projectRoot, p);
    const loaded = loadSnapshotFrom(abs);
    if (!loaded) return undefined;
    return { ...loaded, source: path.relative(options.projectRoot, abs).split(path.sep).join("/") || ".", kind };
  };
  const previous = (): LoadedBaseline | undefined => {
    const loaded = loadSnapshotFrom(path.join(options.outputDirAbs, PREVIOUS_DIR));
    return loaded ? { ...loaded, source: "previous run", kind: "previous" } : undefined;
  };

  if (options.baseline === "previous") return previous();
  if (options.baseline) {
    const found = fromPath(options.baseline, "configured");
    if (!found) console.warn(`[spec-doc-reporter] Behaviour Diff: no ${SNAPSHOT_FILE} found at baseline "${options.baseline}".`);
    return found;
  }
  if (env.SPEC_DOC_BASELINE) {
    const found = fromPath(env.SPEC_DOC_BASELINE, "configured");
    if (found) return found;
    console.warn(`[spec-doc-reporter] Behaviour Diff: no ${SNAPSHOT_FILE} found at SPEC_DOC_BASELINE "${env.SPEC_DOC_BASELINE}".`);
  }
  const committed = fromPath(options.baselineDir ?? DEFAULT_BASELINE_DIR, "committed");
  if (committed) return committed;
  return previous();
}

/** Copy a snapshot and the images it refers to into `destDir`, keeping relative paths. */
export function copySnapshotWithImages(snapshot: BehaviourSnapshot, sourceDir: string, destDir: string): number {
  fs.rmSync(destDir, { recursive: true, force: true });
  fs.mkdirSync(destDir, { recursive: true });
  let copied = 0;
  for (const rel of snapshotImagePaths(snapshot)) {
    if (path.isAbsolute(rel) || rel.split(/[\\/]/).includes("..")) continue;
    const from = path.join(sourceDir, rel);
    const to = path.join(destDir, rel);
    try {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to);
      copied++;
    } catch {
      // image missing: the fingerprint in the snapshot still allows comparison
    }
  }
  fs.writeFileSync(path.join(destDir, SNAPSHOT_FILE), JSON.stringify(snapshot, null, 2));
  return copied;
}

/**
 * Called when a run starts, before the artifacts folder is emptied: keep the last run's snapshot
 * and images so this run can be compared against it.
 */
export function preservePreviousRun(outputDirAbs: string): boolean {
  const snapshot = readSnapshot(path.join(outputDirAbs, SNAPSHOT_FILE));
  if (!snapshot) return false;
  try {
    copySnapshotWithImages(snapshot, outputDirAbs, path.join(outputDirAbs, PREVIOUS_DIR));
    return true;
  } catch {
    return false;
  }
}

/**
 * Copy a baseline image into the current report so the Changes tab can show it.
 * Returns its path relative to the report folder, or undefined if the image is not available.
 */
export function importBaselineImage(baselineDir: string, rel: string, sha1: string, outputDirAbs: string): string | undefined {
  if (!rel || path.isAbsolute(rel) || rel.split(/[\\/]/).includes("..")) return undefined;
  const from = path.join(baselineDir, rel);
  if (!fs.existsSync(from)) return undefined;
  const target = path.join(BASELINE_ASSETS_DIR, sha1.slice(0, 20) + (path.extname(rel) || ".png"));
  const abs = path.join(outputDirAbs, target);
  try {
    if (!fs.existsSync(abs)) {
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.copyFileSync(from, abs);
    }
    return target.split(path.sep).join("/");
  } catch {
    return undefined;
  }
}
