"use client";

import { useEffect, useId, useRef, useState } from "react";
import { type DiagramKind, toMermaid } from "@/lib/diagram/to-mermaid";
import type { Diagram } from "@/lib/diagram/diagram-data";
import { usePanZoom } from "./use-pan-zoom";

type Props = {
  diagram: Diagram;
  kind: DiagramKind;
  /** Describes the picture for people who can't see it. */
  title: string;
  /** The GitHub page that a node opens. */
  getLink: (node: Diagram["nodes"][number]) => string;
};

const SVG = "http://www.w3.org/2000/svg";

export function MermaidDiagram({ diagram, kind, title, getLink }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const zoom = usePanZoom(container);
  // Mermaid needs an id that is also valid in CSS.
  const id = `diagram${useId().replace(/\W/g, "")}`;
  const isDark = useDarkMode();
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    let isCurrent = true;

    async function draw() {
      // Mermaid is big, so the browser only downloads it when it's needed.
      const { default: mermaid } = await import("mermaid");
      mermaid.initialize({
        startOnLoad: false,
        // Mermaid then cleans the picture, so no scripts can get in.
        securityLevel: "strict",
        theme: isDark ? "dark" : "neutral",
        // We set the size ourselves, in usePanZoom.
        flowchart: { useMaxWidth: false, wrappingWidth: 260 },
      });
      const { svg } = await mermaid.render(id, toMermaid(diagram, { kind, isDark }));
      if (!isCurrent || !container.current) return;
      container.current.innerHTML = svg;
      addLinks(container.current, diagram, getLink);
      zoom.fit();
    }

    draw().then(
      () => isCurrent && setHasFailed(false),
      (error: unknown) => {
        console.error("Couldn't draw the diagram:", error);
        if (isCurrent) setHasFailed(true);
      },
    );
    return () => {
      isCurrent = false;
    };
    // getLink only depends on the repo, which changes together with diagram.
  }, [diagram, kind, id, isDark]);

  return (
    <>
      {hasFailed && (
        <p className="error">
          The diagram couldn&apos;t be drawn. Its details are listed below.
        </p>
      )}
      <div ref={frame} className={`diagram-frame ${kind}`} hidden={hasFailed}>
        <div className="diagram-tools">
          <button type="button" onClick={zoom.zoomOut} aria-label="Zoom out">
            −
          </button>
          <span>{Math.round(zoom.scale * 100)}%</span>
          <button type="button" onClick={zoom.zoomIn} aria-label="Zoom in">
            +
          </button>
          <button type="button" onClick={zoom.showAll}>
            Show all
          </button>
          <button type="button" onClick={() => toggleFullScreen(frame.current)}>
            Full screen
          </button>
        </div>
        <div
          ref={container}
          className="diagram"
          role="group"
          aria-label={title}
        />
      </div>
    </>
  );
}

/**
 * Strict mode turns off Mermaid's own links, so we put each node inside a
 * normal link. That also makes the Tab key and "open in new tab" work.
 */
function addLinks(
  container: HTMLElement,
  { nodes }: Diagram,
  getLink: Props["getLink"],
) {
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  for (const element of container.querySelectorAll("g.node")) {
    // Mermaid turns our id "n3" into something like "…flowchart-n3-7".
    const nodeId = /flowchart-(n\d+)-\d+$/.exec(element.id)?.[1];
    const node = nodeId && nodesById.get(nodeId);
    if (!node) continue;

    const link = document.createElementNS(SVG, "a");
    link.setAttribute("href", getLink(node));
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noreferrer");
    link.setAttribute(
      "aria-label",
      `${node.label}: open ${node.path || "the top folder"}${node.code ? `, line ${node.code.line},` : ""} on GitHub`,
    );
    const tooltip = document.createElementNS(SVG, "title");
    tooltip.textContent = node.description;
    element.replaceWith(link);
    link.append(tooltip, element);
  }
}

function toggleFullScreen(element: HTMLElement | null) {
  const change = document.fullscreenElement
    ? document.exitFullscreen()
    : element?.requestFullscreen();
  change?.catch((error: unknown) =>
    console.error("Couldn't change to full screen:", error),
  );
}

function useDarkMode(): boolean {
  const [isDark, setIsDark] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setIsDark(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return isDark;
}
