import type { RepoFile } from "../github/repo-data";

// Folder and file names that say nothing about what a file is for.
const GENERIC_WORDS = new Set(
  (
    "api app application backend client common component controller core " +
    "frontend handler index internal lib main page pkg route router server " +
    "service shared src util utils web"
  ).split(" "),
);

/**
 * Does a line of code point to another file or folder? Without an import we
 * can't be sure, but it should at least mention something from the other file:
 * - a word from its path, as fetch("/api/posts") does for api/posts/route.ts
 * - a function or class that it defines, as c.Next() does for context.go
 * - a database table that it defines, as db.post.create() does for a schema
 * - a web address that it contains too, as in app.post("/api/posts")
 */
export function namesTarget(
  line: string,
  fromPath: string,
  targetPath: string,
  /** The target's code: one file, or all files we read in a folder. */
  targetFiles: RepoFile[],
): boolean {
  // Names that are called, as in "save(", or used as a tag, as in "<Editor".
  const names = [
    ...line.matchAll(/([A-Za-z_]\w{3,})\s*\(|<([A-Z]\w{3,})/g),
  ].map((match) => match[1] ?? match[2]);
  // "public void save(Article article)" starts a function. It calls nothing.
  if (names.some((name) => defines(line, name))) return false;

  const words = new Set(splitWords(line));
  if (pathWords(fromPath, targetPath).some((word) => words.has(word))) {
    return true;
  }
  const addresses = findAddresses(line);
  return targetFiles.some(
    ({ content }) =>
      names.some((name) => defines(content, name)) ||
      tableNames(content).some((name) => words.has(name)) ||
      addresses.some((address) => containsAddress(content, address)),
  );
}

/** "model Post {" and "CREATE TABLE posts" both give "post". */
function tableNames(code: string): string[] {
  const found = code.matchAll(
    /^\s*(?:model|create\s+table(?:\s+if\s+not\s+exists)?)\s+["'`]?(\w+)/gim,
  );
  return [...found].flatMap((match) => splitWords(match[1]));
}

/** Addresses in quotes: fetch(`/api/posts/${id}`) gives "/api/posts". */
function findAddresses(line: string): string[] {
  return [...line.matchAll(/["'`]((?:\/[\w.-]+)+)/g)].map((match) => match[1]);
}

/** Only whole parts count, so "/api/post" doesn't match "/api/posts". */
function containsAddress(code: string, address: string): boolean {
  const escaped = address.replace(/[.]/g, "\\.");
  return new RegExp(`["'\`]${escaped}(?![\\w.-])`).test(code);
}

/** The words that tell the target apart from the file we come from. */
function pathWords(fromPath: string, targetPath: string): string[] {
  const from = fromPath.split("/");
  const parts = targetPath.replace(/\.\w+$/, "").split("/");
  // Both files are in these folders, so their names prove nothing.
  while (parts.length > 1 && parts[0] === from[0]) {
    parts.shift();
    from.shift();
  }
  const words = splitWords(parts.join("/"));
  const specific = words.filter((word) => !GENERIC_WORDS.has(word));
  return specific.length > 0 ? specific : words;
}

/** "/api/blogPosts" becomes "api", "blog" and "post". */
function splitWords(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .map((word) => word.replace(/(?<=\w{3})s$/, ""))
    .filter((word) => word.length > 2);
}

function defines(code: string, name: string): boolean {
  const keyword =
    "(?:function\\*?|def|class|func(?:\\s*\\([^)]*\\))?|const|let|var|interface|record|struct|type)";
  const modifier =
    "(?:public|private|protected|internal|static|async|final|override|virtual)";
  return new RegExp(
    `\\b${keyword}\\s+${name}\\b|^\\s*(?:${modifier}\\s+)+[^=;()]*\\b${name}\\s*[(<]`,
    "m",
  ).test(code);
}
