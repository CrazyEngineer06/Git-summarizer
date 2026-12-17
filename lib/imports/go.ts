import type { RepoFile } from "../github/repo-data";
import { groupPosition, maskCode } from "./mask-code";
import { joinPath, parentOf, type RepoPaths } from "./repo-paths";
import type { FoundImport, ImportFinder } from "./types";

const IMPORT_ONE = /^[ \t]*import[ \t]+(?:[\w.]+[ \t]+)?["`]([^"`\n]*)["`]/dgm;
const IMPORT_GROUP = /^[ \t]*import[ \t]*\(([^)]*)\)/dgm;
const QUOTED = /["`]([^"`\n]*)["`]/dg;

/** Go imports whole folders, so every link here points to a folder. */
export function createGoFinder(
  files: RepoFile[],
  paths: RepoPaths,
): ImportFinder {
  // go.mod says which import path stands for its folder.
  const modules = files
    .filter((file) => /(^|\/)go\.mod$/.test(file.path))
    .flatMap((file) => {
      const name = /^[ \t]*module[ \t]+"?([^\s"]+)/m.exec(file.content)?.[1];
      return name ? [{ name, folder: parentOf(file.path) }] : [];
    })
    .sort((a, b) => b.name.length - a.name.length);

  return (file) => {
    const masked = maskCode(file.content, "go");
    const found: FoundImport[] = [];
    const add = (start: number, end: number) => {
      const folder = resolve(file.content.slice(start, end));
      if (folder !== null) {
        found.push({ index: start, targets: [{ to: folder, toType: "folder" }] });
      }
    };

    for (const match of masked.matchAll(IMPORT_ONE)) {
      add(...groupPosition(match));
    }
    for (const group of masked.matchAll(IMPORT_GROUP)) {
      const [offset] = groupPosition(group);
      for (const match of group[1].matchAll(QUOTED)) {
        const [start, end] = groupPosition(match);
        add(offset + start, offset + end);
      }
    }
    return found;
  };

  function resolve(name: string): string | null {
    const module = modules.find(
      (m) => name === m.name || name.startsWith(`${m.name}/`),
    );
    if (!module) return null;
    const folder = joinPath(module.folder, name.slice(module.name.length));
    return folder !== null && paths.folderHas(folder, ".go") ? folder : null;
  }
}
