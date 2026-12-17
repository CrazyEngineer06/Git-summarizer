import type { RepoFile } from "../github/repo-data";

/** Proof that one file uses another file or folder of the same repo. */
export type ImportLink = {
  from: string;
  /** "" means the top folder of the repo. */
  to: string;
  toType: "file" | "folder";
  /** Where the import is in the "from" file, counting from 1. */
  line: number;
  /** True if it isn't an import, but a use of a name from the other file. */
  isUse?: boolean;
};

/** What an import points to, before we add where it was found. */
export type Target = Pick<ImportLink, "to" | "toType">;

/** An import written in a file, with every target it could be matched to. */
export type FoundImport = { index: number; targets: Target[] };

/** Finds the imports of one file. Each language has its own version. */
export type ImportFinder = (file: RepoFile) => FoundImport[];
