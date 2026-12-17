import type { RepoFile } from "../github/repo-data";
import { type CodeStyle, maskCode } from "./mask-code";
import { parentOf } from "./repo-paths";
import type { ImportLink } from "./types";

// Short names, such as "id", could mean anything.
const MIN_NAME_LENGTH = 3;

const STYLES: Record<string, CodeStyle> = {
  go: "go",
  java: "java",
  cs: "csharp",
};

type CodeFile = {
  path: string;
  language: string;
  folder: string;
  /** Without comments and text, which could mention a name by chance. */
  lines: string[];
  names: string[];
  /** The name that other Go folders use for this one, as in "render.JSON". */
  goPackage: string;
  /** C# methods that work without naming the class they are in. */
  extensions: string[];
};

/**
 * In Go, Java and C#, files in the same folder use each other without an
 * import, and Go and C# imports only name a folder. So look for the names
 * that one file defines and another one uses.
 */
export function findUses(
  files: RepoFile[],
  imports: ImportLink[],
): ImportLink[] {
  const codeFiles = files.flatMap(readCodeFile);
  const definedIn = countDefinitions(codeFiles);
  const isClear = (file: CodeFile, name: string) =>
    name.length >= MIN_NAME_LENGTH &&
    definedIn.get(`${file.language} ${file.folder} ${name}`) === 1;

  const uses: ImportLink[] = [];
  for (const from of codeFiles) {
    for (const to of codeFiles) {
      if (from === to || from.language !== to.language) continue;
      const isSameFolder = from.folder === to.folder;
      const names = canSee(from, to, imports)
        ? to.names.filter((n) => isClear(to, n) && !from.names.includes(n))
        : [];
      const patterns = [
        // Go writes the package before a name from another folder.
        ...names.map((name) =>
          from.language === "go" && !isSameFolder
            ? `(?<![\\w.])${to.goPackage}\\.${name}\\b`
            : `(?<![\\w.])${name}\\b`,
        ),
        ...to.extensions.map((name) => `\\.${name}\\s*[(<]`),
      ];
      if (patterns.length === 0) continue;
      const pattern = new RegExp(patterns.join("|"));
      const index = from.lines.findIndex((line) => pattern.test(line));
      if (index === -1) continue;
      uses.push({
        from: from.path,
        to: to.path,
        toType: "file",
        line: index + 1,
        isUse: true,
      });
    }
  }
  return uses;
}

function canSee(from: CodeFile, to: CodeFile, imports: ImportLink[]): boolean {
  if (from.folder === to.folder) return true;
  // Java imports name the exact class, so find-imports.ts covers the rest.
  if (from.language === "java") return false;
  return imports.some(
    (link) =>
      link.to === to.folder &&
      (link.from === from.path ||
        // "global using" in C# counts for the whole project around it.
        (/GlobalUsings\.cs$/.test(link.from) &&
          from.path.startsWith(`${parentOf(link.from)}/`))),
  );
}

function readCodeFile(file: RepoFile): CodeFile[] {
  const language = file.path.slice(file.path.lastIndexOf(".") + 1);
  const style = STYLES[language];
  if (!style) return [];
  const code = maskCode(file.content, style);
  const find = (pattern: RegExp) => [
    ...new Set([...code.matchAll(pattern)].map((match) => match[1])),
  ];
  return [
    {
      path: file.path,
      language,
      folder: parentOf(file.path),
      // "func (r Text) Render(" defines a method, and doesn't use "Render".
      lines: code
        .replace(/^(func\s*\([^)\n]*\)\s*)\w+/gm, "$1")
        .split("\n"),
      goPackage: /^package\s+(\w+)/m.exec(code)?.[1] ?? "",
      names:
        language === "go"
          ? find(/^(?:func|type)\s+([A-Za-z_]\w*)/gm)
          : find(/\b(?:class|interface|record|struct|enum)\s+([A-Z]\w*)/g),
      extensions:
        language === "cs"
          ? find(/\bstatic\s[^;={}()]*\b(\w+)\s*(?:<[^>()]*>)?\(\s*this\b/g)
          : [],
    },
  ];
}

/** A name that two files in a folder define doesn't point to either one. */
function countDefinitions(files: CodeFile[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { language, folder, names } of files) {
    for (const name of names) {
      const key = `${language} ${folder} ${name}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}
