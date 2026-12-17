import type { RepoData } from "../github/repo-data";
import type { Summary } from "./summary-data";

const MAX_TECH = 10;
const MAX_FOLDERS = 12;
const MAX_STEPS = 8;

/**
 * Drops everything that points to a file or folder that doesn't exist.
 * This proves the source is real, not that Gemini described it correctly.
 */
export function checkSummary(
  summary: Summary,
  data: RepoData,
): { summary: Summary; droppedCount: number } {
  const folders = new Set(
    data.entries.filter((e) => e.type === "folder").map((e) => e.path),
  );
  // Gemini only read these files, so it can't know about any others.
  const files = new Set(data.files.map((file) => file.path));

  const seenFolders = new Set<string>();
  const checked: Summary = {
    purpose: summary.purpose.trim(),
    techStack: summary.techStack.filter((tech) => files.has(tech.source)),
    folders: summary.folders
      .map((folder) => ({ ...folder, path: folder.path.replace(/\/+$/, "") }))
      .filter(({ path }) => {
        if (!folders.has(path) || seenFolders.has(path)) return false;
        seenFolders.add(path);
        return true;
      }),
    howToRun: summary.howToRun.filter((step) => files.has(step.source)),
  };

  const countItems = (s: Summary) =>
    s.techStack.length + s.folders.length + s.howToRun.length;
  return {
    droppedCount: countItems(summary) - countItems(checked),
    summary: {
      ...checked,
      techStack: checked.techStack.slice(0, MAX_TECH),
      folders: checked.folders.slice(0, MAX_FOLDERS),
      howToRun: checked.howToRun.slice(0, MAX_STEPS),
    },
  };
}
