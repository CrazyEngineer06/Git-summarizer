import type { Diagram, DiagramNode } from "./diagram-data";
import { groupColors } from "./group-colors";

const MAX_LABEL = 40;

/** "steps" is a flowchart, with numbered boxes. */
export type DiagramKind = "parts" | "steps";

type Options = { kind?: DiagramKind; isDark?: boolean };

// What goes around the text of a box decides its shape.
const SHAPES = {
  code: ["[", "]"],
  entry: ["([", "])"],
  database: ["[(", ")]"],
} as const;

/**
 * Writes Mermaid code from a checked diagram. Because we write it ourselves,
 * it is always valid, whatever text the labels contain.
 */
export function toMermaid(
  diagram: Diagram,
  { kind = "parts", isDark = false }: Options = {},
): string {
  const boxes =
    kind === "steps"
      ? diagram.nodes.map((node, i) => `  ${writeStep(node, i + 1)}`)
      : writeGroups(diagram.nodes, isDark);
  return ["flowchart TD", ...boxes, ...writeArrows(diagram)].join("\n");
}

/** Puts the parts in colored areas, with one color for each group. */
function writeGroups(nodes: DiagramNode[], isDark: boolean): string[] {
  const groups = new Map<string, DiagramNode[]>();
  for (const node of nodes) {
    const name = node.group ?? "";
    groups.set(name, [...(groups.get(name) ?? []), node]);
  }

  return [...groups].flatMap(([name, members], i) => {
    const { area, box, border, text } = groupColors(i, isDark);
    const boxes = members.map((node) => `  ${writePart(node)}`);
    return [
      // A part without a group stands on its own.
      ...(name
        ? [
            `  subgraph g${i}["${escape(shorten(name))}"]`,
            ...boxes,
            "  end",
            `  style g${i} fill:${area},stroke:${border},color:${text}`,
          ]
        : boxes),
      `  classDef c${i} fill:${box},stroke:${border},color:${text}`,
      `  class ${members.map((node) => node.id).join(",")} c${i}`,
    ];
  });
}

function writePart(node: DiagramNode): string {
  const [open, close] = SHAPES[node.shape ?? "code"];
  const lines = [
    shorten(node.label),
    repeats(node.label, node.kind ?? "") ? "" : shorten(node.kind ?? ""),
    shortPath(node),
  ];
  return `${node.id}${open}"${writeLines(lines)}"${close}`;
}

/** "Auth configuration" doesn't need "configuration" below it. */
function repeats(label: string, kind: string): boolean {
  const words = label.toLowerCase().split(/\s+/);
  return kind.toLowerCase().split(/\s+/).every((word) => words.includes(word));
}

function writeStep(node: DiagramNode, number: number): string {
  const line = node.code ? `, line ${node.code.line}` : "";
  const title = `${number}. ${shorten(node.label)}`;
  return `${node.id}["${writeLines([title, shortPath(node) + line])}"]`;
}

function writeArrows({ edges }: Diagram): string[] {
  return edges.map((edge) => {
    const arrow = edge.proof.kind === "quote" ? "-.->" : "-->";
    const label = escape(shorten(edge.label));
    return `  ${edge.from} ${arrow}${label ? `|"${label}"|` : ""} ${edge.to}`;
  });
}

function writeLines(lines: string[]): string {
  return lines
    .filter((line) => line !== "")
    .map((line) => escape(line))
    .join("<br/>");
}

/** The last two parts of a path, which is enough to recognize it. */
function shortPath({ path, type }: DiagramNode): string {
  if (path === "") return "top folder";
  const parts = path.split("/");
  const short = parts.length > 2 ? `…/${parts.slice(-2).join("/")}` : path;
  return type === "folder" ? `${short}/` : short;
}

function shorten(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > MAX_LABEL ? `${clean.slice(0, MAX_LABEL - 1)}…` : clean;
}

/**
 * Replaces everything except letters, digits and spaces with Mermaid's
 * character codes, such as #34; for a quote. A label then can't end early and
 * add its own Mermaid code.
 */
function escape(text: string): string {
  return text.replace(/[^\p{L}\p{N} ]/gu, (char) => `#${char.codePointAt(0)};`);
}
