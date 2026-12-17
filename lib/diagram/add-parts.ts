import type { RepoEntry } from "../github/repo-data";
import { parentOf } from "../imports/repo-paths";
import type { ImportLink } from "../imports/types";
import type { DiagramNode } from "./diagram-data";

const MAX_SHARED_PARTS = 5;
// A whole folder says less than one file, so it must be used more widely.
const MIN_USERS_OF_FILE = 2;
const MIN_USERS_OF_FOLDER = 3;
const FILE_BONUS = 2;

/**
 * Nearly every file imports these, which says nothing about how a project
 * works. So they are only good for parts that nothing else connects.
 */
export function isHelper(path: string): boolean {
  return /(^|\/)(utils?|helpers?|constants?|types?|icons?|common|lib)(\.\w+)?$/i.test(
    path,
  );
}

type Types = Map<string, RepoEntry["type"]>;

/**
 * Gemini often connects a part to a real file that it forgot to list. Add
 * those files, because the arrow may well be right. Returns the new list.
 */
export function addForgottenParts(
  nodes: DiagramNode[],
  edges: { from: string; to: string }[],
  types: Types,
  maxNodes: number,
): DiagramNode[] {
  const result = [...nodes];
  for (const { from, to } of edges) {
    for (const [path, other] of [[from, to], [to, from]]) {
      if (result.length >= maxNodes) return result;
      if (path === "" || !types.has(path) || findOwner(result, path)) continue;
      const partner = findOwner(result, other);
      if (partner) result.push(createPart(path, types, result, [partner]));
    }
  }
  return result;
}

/**
 * Some parts have no imports in common with the others, although they all use
 * the same shared file, such as lib/db.ts. Add the files or folders that
 * connect the most parts, until no loose part gains anything.
 */
export function addSharedParts(
  nodes: DiagramNode[],
  links: ImportLink[],
  types: Types,
  maxNodes: number,
): DiagramNode[] {
  const result = [...nodes];
  const lastCount = Math.min(maxNodes, nodes.length + MAX_SHARED_PARTS);
  while (result.length < lastCount) {
    const loose = findLooseParts(result, links);
    const users = new Map<string, Set<DiagramNode>>();
    for (const { from, to, toType } of links) {
      const user = findOwner(result, from);
      if (!user || to === "" || findOwner(result, to)) continue;
      const targets = toType === "file" ? [to, parentOf(to)] : [to];
      for (const target of targets.filter((path) => path !== "")) {
        users.set(target, (users.get(target) ?? new Set()).add(user));
      }
    }

    const [best] = [...users]
      .filter(
        ([path, parts]) =>
          parts.size >=
            (types.get(path) === "file"
              ? MIN_USERS_OF_FILE
              : MIN_USERS_OF_FOLDER) &&
          [...parts].some((part) => loose.has(part)),
      )
      .map(([path, parts]) => ({
        path,
        parts: [...parts],
        points: parts.size * (types.get(path) === "file" ? FILE_BONUS : 1),
      }))
      .sort((a, b) => Number(isHelper(a.path)) - Number(isHelper(b.path)) || b.points - a.points || (a.path < b.path ? -1 : 1));
    if (!best) break;
    result.push(createPart(best.path, types, result, best.parts));
  }
  return result;
}

/** Parts that no import connects to another part. */
function findLooseParts(
  nodes: DiagramNode[],
  links: ImportLink[],
): Set<DiagramNode> {
  const loose = new Set(nodes);
  for (const link of links) {
    const from = findOwner(nodes, link.from);
    const to = findOwner(nodes, link.to);
    if (!from || !to || from === to) continue;
    loose.delete(from);
    loose.delete(to);
  }
  return loose;
}

/** The closest part that contains this path. */
function findOwner(nodes: DiagramNode[], path: string): DiagramNode | undefined {
  for (let current = path; ; current = parentOf(current)) {
    const node = nodes.find((n) => n.path === current);
    if (node || current === "") return node;
  }
}

function createPart(
  path: string,
  types: Types,
  nodes: DiagramNode[],
  partners: DiagramNode[],
): DiagramNode {
  // Put it with the parts beside it, or else with the ones that use it.
  const neighbours = nodes.filter((n) => parentOf(n.path) === parentOf(path));
  const label = describePath(path);
  const isDatabase = /(^|\/)(db|database)(\.\w+)?$|\.(prisma|sql)$/i.test(path);
  return {
    id: `n${nodes.length}`,
    label: nodes.some((n) => n.label === label)
      ? `${label} (${parentOf(path).split("/").at(-1)})`
      : label,
    path,
    type: types.get(path) ?? "file",
    description: "Added by our own code, because other parts use it.",
    kind: "",
    shape: isDatabase ? "database" : "code",
    group: mostCommonGroup(neighbours.length > 0 ? neighbours : partners),
  };
}

function mostCommonGroup(nodes: DiagramNode[]): string {
  const counts = new Map<string, number>();
  for (const { group = "" } of nodes) {
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

/** "core/ArticleRepository.java" becomes "Article Repository". */
function describePath(path: string): string {
  const parts = path.replace(/\.\w+$/, "").split("/");
  const name = parts.pop() ?? path;
  // These names only make sense together with their folder.
  const isVague = /^(index|main|page|route|layout|__init__|mod)$/i.test(name);
  const words = `${isVague ? `${parts.at(-1) ?? ""} ` : ""}${name}`
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "");
  return words
    .map((word) =>
      word.length < 3 ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1),
    )
    .join(" ");
}
