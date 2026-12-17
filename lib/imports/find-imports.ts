import type { RepoEntry, RepoFile } from "../github/repo-data";
import { createCSharpFinder } from "./csharp";
import { createGoFinder } from "./go";
import { createJavaFinder } from "./java";
import { createJavaScriptFinder } from "./javascript";
import { createPythonFinder } from "./python";
import { parentOf, RepoPaths } from "./repo-paths";
import type { ImportFinder, ImportLink } from "./types";

// Languages we can recognize but have no import rules for yet.
const UNCHECKED_LANGUAGES: Record<string, string> = {
  rb: "Ruby", php: "PHP", rs: "Rust", swift: "Swift", kt: "Kotlin", kts: "Kotlin",
  scala: "Scala", dart: "Dart", ex: "Elixir", exs: "Elixir", clj: "Clojure",
  lua: "Lua", c: "C", h: "C or C++", cc: "C++", cpp: "C++", cxx: "C++", hpp: "C++",
  fs: "F#", vb: "Visual Basic", hs: "Haskell", erl: "Erlang", jl: "Julia", r: "R",
};

export type ImportReport = {
  links: ImportLink[];
  /** Languages in this repo whose imports we can't check. */
  uncheckedLanguages: string[];
};

/**
 * Finds links between parts of the repo by reading import lines. It only sees
 * the files we downloaded, but a link can point to any file in the repo.
 */
export function findImports(
  files: RepoFile[],
  entries: RepoEntry[],
): ImportReport {
  const paths = new RepoPaths(entries);
  const finders: Array<{ fileType: RegExp; find: ImportFinder }> = [
    {
      fileType: /\.([cm]?[jt]sx?|vue|svelte|astro)$/,
      find: createJavaScriptFinder(files, paths),
    },
    { fileType: /\.py$/, find: createPythonFinder(paths) },
    { fileType: /\.java$/, find: createJavaFinder(files, paths) },
    { fileType: /\.go$/, find: createGoFinder(files, paths) },
    { fileType: /\.cs$/, find: createCSharpFinder(files, paths) },
  ];

  const links = new Map<string, ImportLink>();
  const unchecked = new Set<string>();
  for (const file of files) {
    const finder = finders.find(({ fileType }) => fileType.test(file.path));
    if (!finder) {
      const extension = file.path.slice(file.path.lastIndexOf(".") + 1);
      const language = UNCHECKED_LANGUAGES[extension.toLowerCase()];
      if (language) unchecked.add(language);
      continue;
    }

    for (const { index, targets } of finder.find(file)) {
      for (const { to, toType } of targets) {
        const isItself =
          to === file.path ||
          (toType === "folder" && to === parentOf(file.path));
        const key = `${file.path}\n${to}`;
        // Keep the first import when a file imports the same thing twice.
        if (isItself || links.has(key)) continue;
        const line = file.content.slice(0, index).split("\n").length;
        links.set(key, { from: file.path, to, toType, line });
      }
    }
  }

  return {
    links: [...links.values()].sort(
      (a, b) => compare(a.from, b.from) || a.line - b.line || compare(a.to, b.to),
    ),
    uncheckedLanguages: [...unchecked].sort(),
  };
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
