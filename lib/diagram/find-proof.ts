import type { RepoData, RepoFile } from "../github/repo-data";
import { type CodeStyle, maskCode } from "../imports/mask-code";
import { parentOf } from "../imports/repo-paths";
import type { ImportLink } from "../imports/types";
import type { Proof } from "./diagram-data";

// Shorter quotes, such as "});", could match almost anywhere.
const MIN_QUOTE_LENGTH = 10;

/** Documentation describes the code, so it proves nothing about it. */
export const DOCS_FILE = /\.(md|mdx|rst|adoc)$/i;

const CODE_STYLES: Record<string, CodeStyle> = {
  ts: "js", tsx: "js", mts: "js", cts: "js", js: "js", jsx: "js", mjs: "js",
  cjs: "js", py: "python", java: "java", go: "go", cs: "csharp",
};

/**
 * Looks for lines of code that show one part of a diagram uses another. A part
 * is named by its path, which can be a file or a folder.
 */
export class ProofFinder {
  private readonly parts: Set<string>;
  private readonly filesByPath: Map<string, RepoFile>;

  constructor(
    partPaths: string[],
    private readonly data: RepoData,
    private readonly links: ImportLink[],
  ) {
    this.parts = new Set(partPaths);
    this.filesByPath = new Map(data.files.map((file) => [file.path, file]));
  }

  /**
   * Our own import checker found this link. The strongest proof. If Gemini
   * named exact files, their import explains the arrow best.
   */
  findImport(
    from: string,
    to: string,
    named?: { from: string; to: string },
  ): Proof | null {
    const matches = this.importsBetween(from, to);
    const link =
      matches.find((l) => l.from === named?.from && l.to === named.to) ??
      matches.find((l) => l.from === named?.from || l.to === named?.to) ??
      matches[0];
    return link ? this.toProof(link) : null;
  }

  /**
   * One file in between: "from" imports a file that isn't in the diagram, and
   * that file imports "to".
   */
  findIndirectImport(from: string, to: string): Proof | null {
    for (const first of this.links) {
      if (this.ownerOf(first.from) !== from) continue;
      if (this.ownerOf(first.to) !== undefined) continue;
      const second = this.links.find(
        (l) => l.from === first.to && this.ownerOf(l.to) === to,
      );
      if (second) return { ...this.toProof(first), via: first.to };
    }
    return null;
  }

  private toProof(link: ImportLink): Proof {
    const content = this.filesByPath.get(link.from)?.content ?? "";
    return {
      kind: link.isUse ? "use" : "import",
      file: link.from,
      line: link.line,
      text: shorten(readStatement(content, link.line)),
    };
  }

  countImports(from: string, to: string): number {
    return this.importsBetween(from, to).length;
  }

  private importsBetween(from: string, to: string): ImportLink[] {
    return this.links.filter(
      (l) => this.ownerOf(l.from) === from && this.ownerOf(l.to) === to,
    );
  }

  /**
   * Gemini's quote really is a line of code in the "from" part. If the line
   * appears more than once in a file, we take the one closest to "near".
   */
  findQuote(from: string, quote: string, near: number[] = []): Proof | null {
    for (const file of this.data.files) {
      if (this.ownerOf(file.path) !== from || DOCS_FILE.test(file.path)) {
        continue;
      }
      const found = findLines(file, quote);
      if (found.length > 0) {
        const distance = (line: number) =>
          Math.min(...near.map((other) => Math.abs(other - line)));
        const line = found.reduce((best, next) =>
          distance(next) < distance(best) ? next : best,
        );
        return {
          kind: "quote",
          file: file.path,
          line,
          text: shorten(file.content.split("\n")[line - 1]),
        };
      }
    }
    return null;
  }

  /**
   * Finds the part that a file or folder belongs to. If both "src" and
   * "src/api" are parts, then src/api/a.ts belongs only to "src/api".
   */
  ownerOf(path: string): string | undefined {
    for (let current = path; ; current = parentOf(current)) {
      if (this.parts.has(current)) return current;
      if (current === "") return undefined;
    }
  }
}

/** The numbers of all lines of code that contain the quote. */
export function findLines(file: RepoFile, quote: string): number[] {
  // Gemini tends to add a semicolon where the code has none.
  const wanted = tidy(quote).replace(/;$/, "");
  if (wanted.length < MIN_QUOTE_LENGTH) return [];

  const lines = file.content.split("\n");
  const style = CODE_STYLES[file.path.slice(file.path.lastIndexOf(".") + 1)];
  const code = style ? maskCode(file.content, style).split("\n") : lines;
  return lines.flatMap((line, i) =>
    // A blank line in "code" means the original was only a comment.
    tidy(line).includes(wanted) && code[i].trim() !== "" ? [i + 1] : [],
  );
}

/** Reads an import that may continue on the next lines, as in "import {". */
function readStatement(content: string, line: number): string {
  let text = "";
  for (const next of content.split("\n").slice(line - 1, line + 20)) {
    text += `${next}\n`;
    const opened = text.match(/[({]/g)?.length ?? 0;
    const closed = text.match(/[)}]/g)?.length ?? 0;
    if (opened <= closed) break;
  }
  return text;
}

/** Ignores differences in spacing. */
function tidy(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

function shorten(text: string): string {
  const clean = tidy(text);
  return clean.length > 200 ? `${clean.slice(0, 200)}…` : clean;
}
