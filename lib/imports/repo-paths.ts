import type { RepoEntry } from "../github/repo-data";

/** Quick questions about which files and folders exist in the repo. */
export class RepoPaths {
  private readonly files = new Set<string>();
  private readonly folders = new Set<string>([""]);
  private readonly fileTypesByFolder = new Map<string, Set<string>>();

  constructor(entries: RepoEntry[]) {
    for (const { path, type } of entries) {
      if (type === "folder") {
        this.folders.add(path);
        continue;
      }
      this.files.add(path);
      const folder = parentOf(path);
      const types = this.fileTypesByFolder.get(folder) ?? new Set();
      types.add(path.slice(path.lastIndexOf(".")));
      this.fileTypesByFolder.set(folder, types);
    }
  }

  hasFile(path: string): boolean {
    return this.files.has(path);
  }

  hasFolder(path: string): boolean {
    return this.folders.has(path);
  }

  /** True if the folder directly holds a file that ends in, say, ".go". */
  folderHas(folder: string, fileType: string): boolean {
    return this.fileTypesByFolder.get(folder)?.has(fileType) ?? false;
  }

  allFolders(): Iterable<string> {
    return this.folders;
  }
}

export function parentOf(path: string): string {
  return path.slice(0, Math.max(path.lastIndexOf("/"), 0));
}

/** Joins paths and works out "." and "..". Null if it leaves the repo. */
export function joinPath(...parts: string[]): string | null {
  const result: string[] = [];
  for (const part of parts.join("/").split("/")) {
    if (part === "" || part === ".") continue;
    if (part !== "..") result.push(part);
    else if (result.pop() === undefined) return null;
  }
  return result.join("/");
}

/** The folder itself, then its parent, and so on up to the top (""). */
export function withParents(folder: string): string[] {
  const result = [folder];
  while (folder !== "") {
    folder = parentOf(folder);
    result.push(folder);
  }
  return result;
}
