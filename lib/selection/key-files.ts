import type { RepoEntry } from "../github/repo-data";
import { isTestOrExample } from "./score-file";

const MAX_CONFIG_FILES = 10;
const MAX_FOLDERS_DEEP = 2;

// Files that show what a project is built with and how to run it.
// Earlier patterns win when there are too many files at the same depth.
const CONFIG_PATTERNS: RegExp[] = [
  // JavaScript and TypeScript
  /^package\.json$/,
  /^deno\.jsonc?$/,
  /^pnpm-workspace\.yaml$/,
  /^tsconfig\.json$/,
  /^(next|vite|nuxt|svelte|astro)\.config\.[cm]?[jt]s$/,
  /^angular\.json$/,
  // Python
  /^pyproject\.toml$/,
  /^requirements\.txt$/,
  /^setup\.(py|cfg)$/,
  /^Pipfile$/,
  // Java
  /^pom\.xml$/,
  /^(build|settings)\.gradle(\.kts)?$/,
  // Go
  /^go\.(mod|work)$/,
  // C#
  /\.(sln|slnx|csproj)$/,
  // Other languages
  /^Cargo\.toml$/,
  /^composer\.json$/,
  /^Gemfile$/,
  // Running the project
  /^Dockerfile$/,
  /^(docker-)?compose\.ya?ml$/,
  /^Makefile$/,
  /^\.env\.example$/,
];

const README_PATTERN = /^readme(\.(md|mdx|markdown|rst|txt|adoc))?$/i;
// The places GitHub itself looks for a README. "" is the top folder.
const README_FOLDERS = ["", ".github", "docs"];

function splitPath(path: string): { folder: string; name: string } {
  const slash = path.lastIndexOf("/");
  return slash === -1
    ? { folder: "", name: path }
    : { folder: path.slice(0, slash), name: path.slice(slash + 1) };
}

export function findReadme(entries: RepoEntry[]): string | null {
  for (const readmeFolder of README_FOLDERS) {
    const matches = entries
      .filter((entry) => {
        const { folder, name } = splitPath(entry.path);
        return (
          entry.type === "file" &&
          folder === readmeFolder &&
          README_PATTERN.test(name)
        );
      })
      .map((entry) => entry.path);
    if (matches.length > 0) {
      return matches.find((path) => /\.md$/i.test(path)) ?? matches[0];
    }
  }
  return null;
}

/** Picks config files, preferring those nearest the top of the repo. */
export function findConfigFiles(entries: RepoEntry[]): string[] {
  return entries
    .filter((entry) => entry.type === "file" && !isTestOrExample(entry.path))
    .map(({ path }) => {
      const { name } = splitPath(path);
      return {
        path,
        depth: path.split("/").length - 1,
        rank: CONFIG_PATTERNS.findIndex((pattern) => pattern.test(name)),
      };
    })
    .filter((file) => file.rank !== -1 && file.depth <= MAX_FOLDERS_DEEP)
    .sort(
      (a, b) =>
        a.depth - b.depth || a.rank - b.rank || (a.path < b.path ? -1 : 1),
    )
    .slice(0, MAX_CONFIG_FILES)
    .map((file) => file.path);
}
