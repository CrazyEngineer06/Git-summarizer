import { cleanPath } from "../diagram/clean-path";
import type { DiagramEdge, DiagramNode, Proof } from "../diagram/diagram-data";
import { DOCS_FILE, findLines, ProofFinder } from "../diagram/find-proof";
import { namesTarget } from "../diagram/names-target";
import type { RepoData, RepoFile } from "../github/repo-data";
import type { ImportLink } from "../imports/types";
import type { Flow, FlowDraft } from "./flow-data";

const MAX_STEPS = 12;

/**
 * Keeps only the steps whose line of code exists and the arrows that the code
 * supports. Everything else goes into "rejected", so the page can show it.
 */
export function checkFlow(
  draft: FlowDraft,
  data: RepoData,
  links: ImportLink[],
): Flow {
  const rejected: Flow["rejected"] = [];
  const files = new Map(data.files.map((file) => [file.path, file]));
  const proofs = new ProofFinder([...files.keys()], data, links);
  const clearLines = findClearLines(draft, files);

  const steps: DiagramNode[] = [];
  const edges = new Map<string, DiagramEdge>();
  const pathOf = (id: string) => steps.find((step) => step.id === id)?.path;

  /** Finds the line that takes the flow from one step to the next. */
  function findArrowProof(
    from: DiagramNode,
    to: DiagramNode,
    quotes: string[],
  ): Proof | null {
    const imported = proofs.findImport(from.path, to.path);
    if (imported) return imported;
    const target = files.get(to.path);
    // If the flow came from the other file, it can also return there.
    const isReturn = [...edges.values()].some(
      (edge) => pathOf(edge.from) === to.path && pathOf(edge.to) === from.path,
    );
    for (const quote of quotes) {
      const proof = proofs.findQuote(
        from.path,
        quote,
        clearLines.get(from.path),
      );
      if (!proof || !target) continue;
      if (
        from.path === to.path ||
        isReturn ||
        namesTarget(proof.text, from.path, to.path, [target])
      ) {
        return proof;
      }
    }
    return null;
  }

  // Gemini counts its steps from 1, including the ones we reject.
  const stepByNumber = new Map<number, DiagramNode>();
  draft.steps.forEach((step, i) => {
    const label = step.label.trim() || step.path;
    const path = cleanPath(step.path);
    const reject = (reason: string) =>
      rejected.push({ item: `Step "${label}"`, reason });

    if (!files.has(path)) {
      reject(`${step.path} isn't one of the files we read.`);
      return;
    }
    if (DOCS_FILE.test(path)) {
      reject(`${path} is documentation, not code.`);
      return;
    }
    const proof = proofs.findQuote(path, step.quote, clearLines.get(path));
    if (!proof) {
      reject(`"${step.quote.trim()}" isn't in the code of ${path}.`);
      return;
    }
    const same = steps.find(
      (other) => other.path === path && other.code?.line === proof.line,
    );
    if (same) {
      reject(`It is the same line as "${same.label}".`);
      // Arrows to and from this step then belong to the other one.
      stepByNumber.set(i + 1, same);
      return;
    }
    if (steps.length >= MAX_STEPS) {
      reject("Too many steps.");
      return;
    }
    const node: DiagramNode = {
      id: `n${steps.length}`,
      label,
      path,
      type: "file",
      description: step.description.trim(),
      code: { line: proof.line, text: proof.text },
    };
    steps.push(node);
    stepByNumber.set(i + 1, node);
  });

  draft.steps.forEach((step, i) => {
    for (const next of step.next) {
      const from = stepByNumber.get(i + 1);
      const to = stepByNumber.get(next.step);
      const reject = (reason: string) => {
        const toLabel = to?.label ?? draft.steps[next.step - 1]?.label;
        rejected.push({
          item: `Arrow from "${from?.label ?? step.label}" to "${toLabel ?? `step ${next.step}`}"`,
          reason,
        });
      };

      if (!from || !to) {
        reject("One of its steps was rejected or doesn't exist.");
        continue;
      }
      const key = `${from.id} ${to.id}`;
      if (from === to || edges.has(key)) continue;
      // The line of the step itself often leads to the next one too.
      const proof = findArrowProof(from, to, [next.quote, step.quote]);
      if (!proof) {
        reject("We found no import, and no line that points to the next step.");
        continue;
      }
      edges.set(key, {
        from: from.id,
        to: to.id,
        label: next.label.trim(),
        proof,
      });
    }
  });

  const connected = keepConnected(steps, [...edges.values()]);
  for (const step of steps) {
    if (!connected.steps.includes(step)) {
      rejected.push({
        item: `Step "${step.label}"`,
        reason: "We couldn't show how the flow gets there.",
      });
    }
  }

  return {
    title: draft.title.trim(),
    description: draft.description.trim(),
    nodes: connected.steps,
    edges: connected.edges,
    rejected,
  };
}

/**
 * The same line can appear in several functions of a file. To pick the right
 * one, we first collect the quotes that can only mean one line. The right copy
 * of a repeated line is most likely the one closest to those.
 */
function findClearLines(
  draft: FlowDraft,
  files: Map<string, RepoFile>,
): Map<string, number[]> {
  const result = new Map<string, number[]>();
  for (const step of draft.steps) {
    const file = files.get(cleanPath(step.path));
    if (!file) continue;
    const clear = [step.quote, ...step.next.map((next) => next.quote)]
      .map((quote) => findLines(file, quote))
      .filter((lines) => lines.length === 1)
      .flat();
    result.set(file.path, [...(result.get(file.path) ?? []), ...clear]);
  }
  return result;
}

/**
 * A rejected step or arrow can cut a flow into pieces. Keep the longest piece:
 * the one whose first step leads to the most other steps.
 */
function keepConnected(steps: DiagramNode[], edges: DiagramEdge[]) {
  let best = new Set<string>();
  for (const start of steps) {
    // A Set keeps growing while we loop over it, so this follows every arrow.
    const reached = new Set([start.id]);
    for (const id of reached) {
      for (const edge of edges) if (edge.from === id) reached.add(edge.to);
    }
    if (reached.size > best.size) best = reached;
  }
  return {
    steps: steps.filter((step) => best.has(step.id)),
    edges: edges.filter((edge) => best.has(edge.from) && best.has(edge.to)),
  };
}
