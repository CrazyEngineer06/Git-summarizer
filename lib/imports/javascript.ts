import type { RepoFile } from "../github/repo-data";
import { groupPosition, maskCode } from "./mask-code";
import { joinPath, parentOf, type RepoPaths, withParents } from "./repo-paths";
import type { FoundImport, ImportFinder, Target } from "./types";

// These run on masked code, where the text between the quotes is blank.
// Group 1 is that blank text, and its position tells us the real text.
const IMPORT_PATTERNS = [
  // import x from "…", import { a, b } from "…"
  /^[ \t]*import\b[^'"`;()=]*?\bfrom\s*['"]([^'"\n]*)['"]/dgm,
  // export * from "…", export { a, b } from "…"
  /^[ \t]*export\s+(?:type\s+)?(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s*from\s*['"]([^'"\n]*)['"]/dgm,
  // import "…"
  /^[ \t]*import\s*['"]([^'"\n]*)['"]/dgm,
  // import("…") and require("…")
  /(?<![.\w$])(?:import|require)\s*\(\s*['"]([^'"\n]*)['"]/dg,
];

const EXTENSIONS = [
  ".ts", ".tsx", ".d.ts", ".mts", ".cts",
  ".js", ".jsx", ".mjs", ".cjs",
  ".vue", ".svelte", ".astro", ".json",
];

/** A shortcut from tsconfig.json, such as "@/*" for "./src/*". */
type Alias = {
  scope: string;
  prefix: string;
  /** What comes after the "*". Null if there is no "*". */
  suffix: string | null;
  targets: string[];
};
/** A package that lives in this repo, as in a monorepo. */
type LocalPackage = { name: string; folder: string };

export function createJavaScriptFinder(
  files: RepoFile[],
  paths: RepoPaths,
): ImportFinder {
  const aliases = files.flatMap(readAliases);
  const packages = files.flatMap(readPackage);

  return (file) => {
    const masked = maskCode(file.content, "js");
    const found: FoundImport[] = [];
    for (const pattern of IMPORT_PATTERNS) {
      for (const match of masked.matchAll(pattern)) {
        const [start, end] = groupPosition(match);
        const target = resolve(file.path, file.content.slice(start, end));
        if (target) found.push({ index: match.index, targets: [target] });
      }
    }
    return found;
  };

  function resolve(from: string, name: string): Target | null {
    // Build tools allow extras, as in "./logo.svg?url".
    const clean = name.replace(/[?#].*$/, "");
    if (clean.startsWith(".")) return findModule(parentOf(from), clean);

    for (const alias of aliases) {
      const isInScope =
        alias.scope === "" || from.startsWith(`${alias.scope}/`);
      const middle = isInScope ? matchAlias(clean, alias) : null;
      if (middle === null) continue;
      for (const target of alias.targets) {
        // A function, because "$" in plain replacement text is special.
        const result = findModule(target.replace("*", () => middle));
        if (result) return result;
      }
    }

    const local = packages.find(
      (p) => clean === p.name || clean.startsWith(`${p.name}/`),
    );
    if (!local || withParents(parentOf(from)).includes(local.folder)) {
      return null;
    }
    const rest = clean.slice(local.name.length + 1);
    const inside = rest
      ? (findModule(local.folder, rest) ?? findModule(local.folder, "src", rest))
      : null;
    return inside ?? { to: local.folder, toType: "folder" };
  }

  /** Finds the file that a module path stands for, as Node and bundlers do. */
  function findModule(...parts: string[]): Target | null {
    const path = joinPath(...parts);
    if (path === null) return null;
    const inFolder = path === "" ? "index" : `${path}/index`;
    const candidates = [
      path,
      ...EXTENSIONS.map((extension) => path + extension),
      // TypeScript code often says "./a.js" when the file is a.ts.
      ...[".ts", ".tsx", ".mts", ".cts"].map((extension) =>
        path.replace(/\.[cm]?jsx?$/, extension),
      ),
      ...EXTENSIONS.map((extension) => inFolder + extension),
    ];
    const match = candidates.find((candidate) => paths.hasFile(candidate));
    return match === undefined ? null : { to: match, toType: "file" };
  }
}

/** Returns the text that "*" stands for, or null if the alias doesn't fit. */
function matchAlias(name: string, { prefix, suffix }: Alias): string | null {
  if (suffix === null) return name === prefix ? "" : null;
  const fits =
    name.length >= prefix.length + suffix.length &&
    name.startsWith(prefix) &&
    name.endsWith(suffix);
  return fits ? name.slice(prefix.length, name.length - suffix.length) : null;
}

function readAliases(file: RepoFile): Alias[] {
  if (!/(^|\/)[jt]sconfig\.json$/.test(file.path)) return [];
  const config = parseJson(file.content) as {
    compilerOptions?: { baseUrl?: unknown; paths?: unknown };
  } | null;
  const { baseUrl, paths } = config?.compilerOptions ?? {};
  const scope = parentOf(file.path);
  const base = joinPath(scope, typeof baseUrl === "string" ? baseUrl : "");
  if (base === null) return [];

  const aliases: Alias[] = [];
  if (paths && typeof paths === "object") {
    for (const [pattern, targets] of Object.entries(paths)) {
      if (!Array.isArray(targets)) continue;
      const [prefix, suffix] = pattern.split("*");
      aliases.push({
        scope,
        prefix,
        suffix: suffix ?? null,
        targets: targets
          .filter((target) => typeof target === "string")
          .map((target) => `${base}/${target}`),
      });
    }
  }
  // With a baseUrl, "lib/user" can mean <baseUrl>/lib/user.
  if (typeof baseUrl === "string") {
    aliases.push({ scope, prefix: "", suffix: "", targets: [`${base}/*`] });
  }
  // The most specific alias wins.
  return aliases.sort((a, b) => b.prefix.length - a.prefix.length);
}

function readPackage(file: RepoFile): LocalPackage[] {
  if (!/(^|\/)package\.json$/.test(file.path)) return [];
  const config = parseJson(file.content) as { name?: unknown } | null;
  return typeof config?.name === "string" && config.name
    ? [{ name: config.name, folder: parentOf(file.path) }]
    : [];
}

/** Reads JSON that may have comments and extra commas, as tsconfig allows. */
function parseJson(text: string): unknown {
  const masked = maskCode(text, "js");
  let clean = "";
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    if (masked[i] === '"') inString = !inString;
    const isExtraComma =
      !inString &&
      masked[i] === "," &&
      /^\s*[}\]]/.test(masked.slice(i + 1, i + 2_000));
    if (!isExtraComma) clean += inString ? text[i] : masked[i];
  }
  try {
    return JSON.parse(clean);
  } catch {
    return null;
  }
}
