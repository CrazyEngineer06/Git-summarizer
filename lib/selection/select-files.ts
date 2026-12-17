import type { RepoEntry } from "../github/repo-data";
import { findConfigFiles, findReadme } from "./key-files";
import { scoreFile } from "./score-file";
import { getSkipReason, type SkipReason } from "./skip-rules";

// The limits from PLAN.md. They control the cost and speed of the LLM call.
export const MAX_FILES = 40;
export const MAX_FILE_BYTES = 20_000;
export const MAX_TOTAL_BYTES = 300_000;

// Each file picked from a folder makes its neighbours less attractive, so
// one big folder can't fill the whole selection.
const SAME_FOLDER_PENALTY = 4;

export type PickedFile = { path: string; reason: string };
export type SkippedGroup = { reason: SkipReason; count: number };

export type Selection = {
  picked: PickedFile[];
  /** Useful files that ranked too low or didn't fit. */
  leftOut: string[];
  /** Files we never consider, counted by reason. */
  skipped: SkippedGroup[];
};

type Candidate = PickedFile & { points: number; size: number; folder: string };

/** Decides which files to read, using only their paths and sizes. */
export function selectFiles(entries: RepoEntry[]): Selection {
  const skipCounts = new Map<SkipReason, number>();
  const skip = (reason: SkipReason) =>
    skipCounts.set(reason, (skipCounts.get(reason) ?? 0) + 1);

  const usable: RepoEntry[] = [];
  for (const entry of entries) {
    if (entry.type !== "file") continue;
    const reason = getSkipReason(entry.path, entry.size);
    if (reason) skip(reason);
    else usable.push(entry);
  }

  // The README and config files always come first.
  const readme = findReadme(usable);
  const configFiles = findConfigFiles(usable);

  const candidates: Candidate[] = [];
  for (const { path, size } of usable) {
    const configRank = configFiles.indexOf(path);
    const score =
      path === readme
        ? { points: 1000, reason: "README" }
        : configRank !== -1
          ? { points: 900 - configRank * 10, reason: "Config file" }
          : scoreFile(path);
    if (!score) {
      skip("Not needed to understand the code");
      continue;
    }
    candidates.push({
      ...score,
      path,
      size: Math.min(size, MAX_FILE_BYTES),
      folder: path.slice(0, Math.max(path.lastIndexOf("/"), 0)),
    });
  }

  const picked = pickBest(candidates);
  const pickedPaths = new Set(picked.map((file) => file.path));
  return {
    picked,
    leftOut: candidates
      .filter((file) => !pickedPaths.has(file.path))
      .map((file) => file.path),
    skipped: [...skipCounts]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count),
  };
}

// Bigger files usually hold more of the logic. If the sizes match too, use
// the path, so the same repo always gives the same result.
function winsTie(a: Candidate, b: Candidate): boolean {
  return a.size === b.size ? a.path < b.path : a.size > b.size;
}

function pickBest(candidates: Candidate[]): PickedFile[] {
  const picked: PickedFile[] = [];
  const pickedPerFolder = new Map<string, number>();
  const remaining = new Set(candidates);
  let bytesLeft = MAX_TOTAL_BYTES;

  while (picked.length < MAX_FILES) {
    let best: Candidate | null = null;
    let bestPoints = -Infinity;
    for (const file of remaining) {
      if (file.size > bytesLeft) {
        // It can't fit later either, because bytesLeft only goes down.
        remaining.delete(file);
        continue;
      }
      const neighbours = pickedPerFolder.get(file.folder) ?? 0;
      const points = file.points - neighbours * SAME_FOLDER_PENALTY;
      if (
        points > bestPoints ||
        (points === bestPoints && best && winsTie(file, best))
      ) {
        best = file;
        bestPoints = points;
      }
    }
    if (!best) break;

    remaining.delete(best);
    bytesLeft -= best.size;
    picked.push({ path: best.path, reason: best.reason });
    // READMEs and config files don't count against the code beside them.
    if (best.points < 500) {
      pickedPerFolder.set(
        best.folder,
        (pickedPerFolder.get(best.folder) ?? 0) + 1,
      );
    }
  }
  return picked;
}
