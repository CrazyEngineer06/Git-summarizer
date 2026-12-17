import { type RefObject, useEffect, useState } from "react";

const SMALLEST = 0.2;
const BIGGEST = 2.5;
// Below this size, the text gets hard to read.
const READABLE = 0.7;
const DRAG_START_PX = 5;

/** Lets people zoom a drawing and drag it around inside its frame. */
export function usePanZoom(container: RefObject<HTMLElement | null>) {
  const [scale, setScale] = useState(1);

  function applyScale(wanted: number) {
    const frame = container.current;
    const svg = frame?.querySelector("svg");
    if (!frame || !svg) return;
    const next = Math.min(Math.max(wanted, SMALLEST), BIGGEST);
    // Keep looking at the same spot.
    const centerX = (frame.scrollLeft + frame.clientWidth / 2) / frame.scrollWidth;
    const centerY = (frame.scrollTop + frame.clientHeight / 2) / frame.scrollHeight;
    svg.style.maxWidth = "none";
    svg.style.height = "auto";
    svg.style.width = `${svg.viewBox.baseVal.width * next}px`;
    frame.scrollLeft = centerX * frame.scrollWidth - frame.clientWidth / 2;
    frame.scrollTop = centerY * frame.scrollHeight - frame.clientHeight / 2;
    setScale(next);
  }

  /** The scale at which the drawing is as wide as its frame, up to 100%. */
  function widthScale(): number {
    const frame = container.current;
    const svg = frame?.querySelector("svg");
    if (!frame || !svg) return 1;
    const style = getComputedStyle(frame);
    const room =
      frame.clientWidth -
      parseFloat(style.paddingLeft) -
      parseFloat(style.paddingRight);
    return Math.min(room / svg.viewBox.baseVal.width, 1);
  }

  useEffect(() => {
    const frame = container.current;
    if (!frame) return;
    let start: { x: number; y: number; left: number; top: number } | null = null;

    const onDown = (event: PointerEvent) => {
      // Touch screens already scroll by dragging.
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      const { scrollLeft: left, scrollTop: top } = frame;
      start = { x: event.clientX, y: event.clientY, left, top };
    };
    const onMove = (event: PointerEvent) => {
      if (!start) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (!frame.hasPointerCapture(event.pointerId)) {
        if (Math.hypot(dx, dy) < DRAG_START_PX) return;
        // From here on it is a drag, so it no longer clicks a link.
        frame.setPointerCapture(event.pointerId);
      }
      frame.scrollLeft = start.left - dx;
      frame.scrollTop = start.top - dy;
    };
    const onEnd = () => {
      start = null;
    };
    const stopLinkDrag = (event: Event) => event.preventDefault();

    frame.addEventListener("pointerdown", onDown);
    frame.addEventListener("pointermove", onMove);
    frame.addEventListener("pointerup", onEnd);
    frame.addEventListener("pointercancel", onEnd);
    frame.addEventListener("dragstart", stopLinkDrag);
    return () => {
      frame.removeEventListener("pointerdown", onDown);
      frame.removeEventListener("pointermove", onMove);
      frame.removeEventListener("pointerup", onEnd);
      frame.removeEventListener("pointercancel", onEnd);
      frame.removeEventListener("dragstart", stopLinkDrag);
    };
  }, [container]);

  return {
    scale,
    zoomIn: () => applyScale(scale * 1.25),
    zoomOut: () => applyScale(scale / 1.25),
    /** The whole width, even if the text gets small. */
    showAll: () => applyScale(widthScale()),
    /** The whole width if possible, but always readable. */
    fit: () => applyScale(Math.max(widthScale(), READABLE)),
  };
}
