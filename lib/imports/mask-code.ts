export type CodeStyle = "js" | "python" | "java" | "go" | "csharp";

/**
 * Replaces comments and the inside of strings with spaces, so a search can't
 * mistake them for code. The length and line breaks stay the same, so a
 * position in the result is also a position in the original text.
 */
export function maskCode(text: string, style: CodeStyle): string {
  const output = text.split("");
  const blank = (start: number, end: number) => {
    for (let i = start; i < end && i < text.length; i++) {
      if (text[i] !== "\n") output[i] = " ";
    }
  };

  let i = 0;
  let lastSymbol = "";
  while (i < text.length) {
    const commentEnd = findCommentEnd(text, i, style);
    if (commentEnd !== null) {
      blank(i, commentEnd);
      i = commentEnd;
      continue;
    }

    const string = findString(text, i, style, lastSymbol);
    if (string) {
      // Keep the quotes, so that a search can see a string was here.
      blank(string.contentStart, string.contentEnd);
      i = string.end;
      lastSymbol = '"';
      continue;
    }

    if (/\S/.test(text[i])) lastSymbol = text[i];
    i++;
  }
  return output.join("");
}

/** Where group 1 of a match is. The pattern must have the "d" flag. */
export function groupPosition(match: RegExpMatchArray): [number, number] {
  return match.indices?.[1] ?? [0, 0];
}

function indexOrEnd(text: string, search: string, from: number): number {
  const index = text.indexOf(search, from);
  return index === -1 ? text.length : index;
}

function findCommentEnd(
  text: string,
  i: number,
  style: CodeStyle,
): number | null {
  if (style === "python") {
    return text[i] === "#" ? indexOrEnd(text, "\n", i) : null;
  }
  if (text.startsWith("//", i)) return indexOrEnd(text, "\n", i);
  if (text.startsWith("/*", i)) {
    return Math.min(indexOrEnd(text, "*/", i + 2) + 2, text.length);
  }
  return null;
}

type FoundString = { contentStart: number; contentEnd: number; end: number };

function findString(
  text: string,
  i: number,
  style: CodeStyle,
  lastSymbol: string,
): FoundString | null {
  const quote = text[i];

  // """Text over several lines""", in Python, Java and C#.
  const hasTripleQuotes =
    (quote === '"' && style !== "js" && style !== "go") ||
    (quote === "'" && style === "python");
  if (hasTripleQuotes && text.startsWith(quote.repeat(3), i)) {
    return endAt(text, i + 3, quote.repeat(3));
  }

  // C# @"C:\folder", where a backslash is a normal character.
  const before = text.slice(Math.max(i - 2, 0), i);
  if (style === "csharp" && quote === '"' && /@\$?$/.test(before)) {
    let end = i + 1;
    while (end < text.length) {
      if (text[end] !== '"') end++;
      else if (text[end + 1] === '"') end += 2;
      else break;
    }
    return { contentStart: i + 1, contentEnd: end, end: end + 1 };
  }

  if (quote === "`" && style === "go") return endAt(text, i + 1, "`");
  if (quote === "`" && style === "js") return scanQuoted(text, i, "`", true);
  if (quote === '"' || quote === "'") return scanQuoted(text, i, quote, false);

  // A JavaScript regular expression such as /["']/ can contain quotes. A "/"
  // in one of these places can't be a division, so it starts one.
  const canStartRegex =
    lastSymbol === "" ||
    "(,=:[!&|?{};>".includes(lastSymbol) ||
    /\breturn\s*$/.test(text.slice(Math.max(i - 20, 0), i));
  return style === "js" && quote === "/" && canStartRegex
    ? scanRegex(text, i)
    : null;
}

function endAt(text: string, contentStart: number, closing: string): FoundString {
  const contentEnd = indexOrEnd(text, closing, contentStart);
  return { contentStart, contentEnd, end: contentEnd + closing.length };
}

function scanQuoted(
  text: string,
  start: number,
  quote: string,
  canSpanLines: boolean,
): FoundString {
  let i = start + 1;
  while (i < text.length && text[i] !== quote) {
    // A normal string can't span lines, so this was something else, such as
    // the apostrophe in "don't".
    if (text[i] === "\n" && !canSpanLines) {
      return { contentStart: start + 1, contentEnd: i, end: i };
    }
    i += text[i] === "\\" && text[i + 1] !== "\n" ? 2 : 1;
  }
  return { contentStart: start + 1, contentEnd: i, end: i + 1 };
}

function scanRegex(text: string, start: number): FoundString | null {
  let inBrackets = false;
  for (let i = start + 1; i < text.length && text[i] !== "\n"; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === "[") inBrackets = true;
    else if (text[i] === "]") inBrackets = false;
    else if (text[i] === "/" && !inBrackets) {
      return { contentStart: start + 1, contentEnd: i, end: i + 1 };
    }
  }
  return null;
}
