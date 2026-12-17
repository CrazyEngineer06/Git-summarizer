import type { RepoData } from "../github/repo-data";
import type { ImportLink } from "../imports/types";
import { addForgottenParts, addSharedParts, isHelper } from "./add-parts";
import { cleanPath } from "./clean-path";
import type {
  Diagram,
  DiagramDraft,
  DiagramEdge,
  DiagramNode,
} from "./diagram-data";
import { ProofFinder } from "./find-proof";
import { namesTarget } from "./names-target";

const MAX_NODES = 22;
const MAX_EDGES = 34;
// How many arrows we fill up to: 9 for a diagram with 6 parts.
const EDGES_PER_NODE = 1.5;
// Parts without an arrow only clutter a diagram that has enough others.
const ENOUGH_PARTS = 4;

/**
 * Keeps only the nodes that exist and the edges that the code supports.
 * Everything else goes into "rejected", so the page can show it.
 */
export function checkDiagram(
  draft: DiagramDraft,
  data: RepoData,
  links: ImportLink[],
): Diagram {
  const rejected: Diagram["rejected"] = [];
  const types = new Map(data.entries.map((entry) => [entry.path, entry.type]));
  types.set("", "folder");

  const suggested: DiagramNode[] = [];
  const usedPaths = new Set<string>();
  for (const node of draft.nodes) {
    const label = node.label.trim() || node.path;
    const path = cleanPath(node.path);
    const type = types.get(path);
    const reject = (reason: string) =>
      rejected.push({ item: `Part "${label}"`, reason });

    if (type === undefined) reject(`${node.path} isn't in this repo.`);
    else if (usedPaths.has(path)) reject("Another part has the same path.");
    else if (suggested.length >= MAX_NODES) reject("Too many parts.");
    else {
      usedPaths.add(path);
      suggested.push({
        // Our own id, because Gemini's text could have a special meaning in
        // Mermaid code.
        id: `n${suggested.length}`,
        label,
        path,
        type,
        description: node.description.trim(),
        kind: node.kind.trim(),
        shape: node.shape,
        group: node.group.trim(),
      });
    }
  }

  const ends = draft.edges.map(({ from, to }) => ({
    from: cleanPath(from),
    to: cleanPath(to),
  }));
  const nodes = addSharedParts(
    addForgottenParts(suggested, ends, types, MAX_NODES),
    links,
    types,
    MAX_NODES,
  );

  const proofs = new ProofFinder(
    nodes.map((node) => node.path),
    data,
    links,
  );
  const nodeByPath = new Map(nodes.map((node) => [node.path, node]));
  // Gemini sometimes names a file inside a part. That means the part.
  const findNode = (path: string) => {
    const owner = types.has(path) ? proofs.ownerOf(path) : undefined;
    return owner === undefined ? undefined : nodeByPath.get(owner);
  };
  // A quoted line must exist and also say something about the other part.
  const findQuoteFor = (from: string, to: string, quote: string) => {
    const proof = proofs.findQuote(from, quote);
    const targetFiles = data.files.filter((f) => proofs.ownerOf(f.path) === to);
    return proof && namesTarget(proof.text, proof.file, to, targetFiles)
      ? proof
      : null;
  };
  const edges = new Map<string, DiagramEdge>();
  for (const edge of draft.edges) {
    const named = { from: cleanPath(edge.from), to: cleanPath(edge.to) };
    const from = findNode(named.from);
    const to = findNode(named.to);
    const reject = (reason: string) =>
      rejected.push({
        item: `Connection "${from?.label ?? edge.from}" to "${to?.label ?? edge.to}"`,
        reason,
      });

    if (!from || !to) {
      reject("One end isn't a part of this diagram.");
      continue;
    }
    const key = `${from.id} ${to.id}`;
    if (from === to || edges.has(key)) continue;
    if (edges.size >= MAX_EDGES) {
      reject("Too many connections.");
      continue;
    }

    const proof =
      proofs.findImport(from.path, to.path, named) ??
      findQuoteFor(from.path, to.path, edge.quote) ??
      proofs.findIndirectImport(from.path, to.path);
    if (!proof) {
      reject(
        edge.quote.trim()
          ? "We found no import, and the line Gemini quoted isn't in that part's code or doesn't mention the other part."
          : "We found no import that shows it.",
      );
      continue;
    }
    edges.set(key, {
      from: from.id,
      to: to.id,
      label: edge.label.trim(),
      proof,
    });
  }

  addMissingImports(nodes, edges, proofs);

  const connected = nodes.filter((node) => isConnected(node, edges));
  if (connected.length < ENOUGH_PARTS) {
    return { nodes, edges: [...edges.values()], rejected };
  }
  for (const node of nodes) {
    if (connected.includes(node)) continue;
    rejected.push({
      item: `Part "${node.label}"`,
      reason: `We found nothing that connects ${node.path || "it"} to the other parts.`,
    });
  }
  return { nodes: connected, edges: [...edges.values()], rejected };
}

function isConnected(
  { id }: DiagramNode,
  edges: Map<string, DiagramEdge>,
): boolean {
  return [...edges.values()].some((edge) => edge.from === id || edge.to === id);
}

/**
 * Gemini often leaves out connections that we know are real. Add the missing
 * imports between its parts, starting with parts that have no arrow at all
 * and then those with the most imports. An arrow to a general helper is only
 * for parts that would have no arrow otherwise. Stop before the picture gets crowded.
 */
function addMissingImports(
  nodes: DiagramNode[],
  edges: Map<string, DiagramEdge>,
  proofs: ProofFinder,
): void {
  const limit = Math.min(Math.ceil(nodes.length * EDGES_PER_NODE), MAX_EDGES);
  const lonely = new Set(nodes.filter((node) => !isConnected(node, edges)));
  const missing = nodes
    .flatMap((from) => nodes.map((to) => ({ from, to })))
    .filter(({ from, to }) => from !== to && !edges.has(`${from.id} ${to.id}`))
    .map(({ from, to }) => ({
      from,
      to,
      count: proofs.countImports(from.path, to.path),
      isLonely: lonely.has(from) || lonely.has(to),
    }))
    .filter(({ count }) => count > 0)
    .sort(
      (a, b) =>
        Number(isHelper(a.to.path)) - Number(isHelper(b.to.path)) ||
        Number(b.isLonely) - Number(a.isLonely) || b.count - a.count,
    );

  for (const { from, to } of missing) {
    if (edges.size >= limit) break;
    if (isHelper(to.path) && isConnected(from, edges)) continue;
    const proof = proofs.findImport(from.path, to.path);
    if (!proof) continue;
    edges.set(`${from.id} ${to.id}`, {
      from: from.id,
      to: to.id,
      // We know that they connect, but not why.
      label: "",
      proof,
    });
  }

  // Last try for parts that still have no arrow.
  for (const node of nodes) {
    if (isConnected(node, edges) || edges.size >= MAX_EDGES) continue;
    for (const other of nodes) {
      const [from, to] = [node, other];
      const there = proofs.findIndirectImport(from.path, to.path);
      const back = there ? null : proofs.findIndirectImport(to.path, from.path);
      const proof = there ?? back;
      if (from === to || !proof) continue;
      const [start, end] = there ? [from, to] : [to, from];
      edges.set(`${start.id} ${end.id}`, {
        from: start.id,
        to: end.id,
        label: "",
        proof,
      });
      break;
    }
  }
}
