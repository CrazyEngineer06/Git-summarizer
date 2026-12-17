import { MermaidDiagram } from "./mermaid-diagram";
import type { Diagram } from "@/lib/diagram/diagram-data";
import type { DiagramKind } from "@/lib/diagram/to-mermaid";
import { githubLink } from "@/lib/github/links";
import { count } from "./count";

const PROOF_NAMES = {
  import: "import",
  use: "use of its code",
  quote: "quoted line",
};

type Props = {
  title: string;
  source: { owner: string; repo: string; commit: string };
  diagram: Diagram;
  kind: DiagramKind;
};

/** The picture, followed by the proof for everything in it. */
export function DiagramDetails({ title, source, diagram, kind }: Props) {
  const isFlow = kind === "steps";
  const List = isFlow ? "ol" : "ul";
  const { nodes, edges, rejected } = diagram;
  const labels = new Map(nodes.map((node) => [node.id, node.label]));
  const nodeLink = (node: Diagram["nodes"][number]) =>
    githubLink(source, node.type, node.path) +
    (node.code ? `#L${node.code.line}` : "");
  const hasDashed = edges.some((edge) => edge.proof.kind === "quote");

  return (
    <>
      <MermaidDiagram
        diagram={diagram}
        kind={kind}
        title={title}
        getLink={nodeLink}
      />
      <p className="muted">
        {isFlow
          ? "Click a step to open its line of code on GitHub. A solid arrow means that one file imports or uses the other."
          : "Click a part to open it on GitHub, and drag to move around. A solid arrow means that our own code found an import or a use."}
        {hasDashed &&
          " A dashed arrow means Gemini pointed to a line that we found in the code, but it may have misread what that line does."}{" "}
        {isFlow
          ? "Gemini chose the steps, their order and the labels. We checked that every line exists."
          : "Gemini chose the parts and wrote the labels."}
      </p>

      <details>
        <summary>{count(nodes.length, isFlow ? "step" : "part")}</summary>
        <List>
          {nodes.map((node) => (
            <li key={node.id}>
              <strong>{node.label}</strong>
              {node.kind && `, ${node.kind}`} (
              <a
                href={nodeLink(node)}
                target="_blank"
                rel="noreferrer"
              >
                {node.path || "top folder"}
                {node.code && `, line ${node.code.line}`}
              </a>
              ): {node.description}
              {node.code && <pre tabIndex={0}>{node.code.text}</pre>}
            </li>
          ))}
        </List>
      </details>

      {edges.length > 0 && (
        <details>
          <summary>{count(edges.length, isFlow ? "arrow" : "connection")}, with proof</summary>
          <ul>
            {edges.map(({ from, to, label, proof }) => (
              <li key={`${from} ${to}`}>
                <strong>{labels.get(from)}</strong> →{" "}
                <strong>{labels.get(to)}</strong>
                {label && `: ${label}`}{" "}
                <span className="source">
                  ({PROOF_NAMES[proof.kind]} in{" "}
                  <a
                    href={`${githubLink(source, "file", proof.file)}#L${proof.line}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {proof.file}, line {proof.line}
                  </a>
                  {proof.via && `, through ${proof.via}`}
                  )
                </span>
                <pre tabIndex={0}>{proof.text}</pre>
              </li>
            ))}
          </ul>
        </details>
      )}

      {rejected.length > 0 && (
        <details>
          <summary>
            {count(rejected.length, "suggestion")} rejected by our checks
          </summary>
          <ul>
            {rejected.map(({ item, reason }, i) => (
              <li key={i}>
                {item}: {reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
