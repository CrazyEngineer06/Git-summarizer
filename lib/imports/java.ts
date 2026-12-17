import type { RepoFile } from "../github/repo-data";
import { maskCode } from "./mask-code";
import { joinPath, parentOf, type RepoPaths } from "./repo-paths";
import type { ImportFinder, Target } from "./types";

const PACKAGE = /^[ \t]*package[ \t]+([\w.]+)[ \t]*;/m;
const IMPORT = /^[ \t]*import[ \t]+(static[ \t]+)?([\w.]+?)(\.\*)?[ \t]*;/gm;

export function createJavaFinder(
  files: RepoFile[],
  paths: RepoPaths,
): ImportFinder {
  const roots = findSourceRoots(files, paths);

  return (file) =>
    [...maskCode(file.content, "java").matchAll(IMPORT)].map((match) => {
      const [, isStatic, name, isWildcard] = match;
      const target = isWildcard && !isStatic ? findPackage(name) : findClass(name);
      return { index: match.index, targets: target ? [target] : [] };
    });

  function findPackage(name: string): Target | null {
    return firstMatch(name, (path) =>
      paths.folderHas(path, ".java") ? { to: path, toType: "folder" } : null,
    );
  }

  function findClass(name: string): Target | null {
    // "a.b.Order.Status" is inside Order.java, so drop parts from the end.
    const parts = name.split(".");
    for (let length = parts.length; length > 1; length--) {
      const className = parts.slice(0, length).join(".");
      const target = firstMatch(className, (path) => {
        const file = [`${path}.java`, `${path}.kt`].find((p) => paths.hasFile(p));
        return file ? { to: file, toType: "file" } : null;
      });
      if (target) return target;
    }
    return null;
  }

  function firstMatch(
    name: string,
    check: (path: string) => Target | null,
  ): Target | null {
    for (const root of roots) {
      const target = check(joinPath(root, name.replaceAll(".", "/"))!);
      if (target) return target;
    }
    return null;
  }
}

/** Finds the folders where package names start, such as src/main/java. */
function findSourceRoots(files: RepoFile[], paths: RepoPaths): Set<string> {
  const roots = new Set<string>();
  for (const folder of paths.allFolders()) {
    if (/(^|\/)src\/(main|test)\/(java|kotlin)$/.test(folder)) roots.add(folder);
  }
  // Other layouts: in a/b/com/acme/X.java, "package com.acme" gives a/b.
  for (const file of files) {
    if (!file.path.endsWith(".java")) continue;
    const name = PACKAGE.exec(maskCode(file.content, "java"))?.[1];
    const packagePath = name?.replaceAll(".", "/");
    const folder = `/${parentOf(file.path)}`;
    if (packagePath && folder.endsWith(`/${packagePath}`)) {
      roots.add(folder.slice(1, -packagePath.length - 1));
    }
  }
  return roots;
}
