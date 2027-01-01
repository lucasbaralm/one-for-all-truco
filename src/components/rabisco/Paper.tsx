"use client";

import { type PointerEvent, type ReactNode, useEffect, useRef } from "react";
import { ERASER, INK_COLORS, INK_SIZES, PAPER_H, PAPER_W } from "@/lib/rabisco/ink";
import { CANVAS_H, CANVAS_W, type Sketch } from "./sketch";
import type { Tool } from "./Tools";

// The sheet of paper: shows the drawing and, for whoever is drawing, catches the pen (mouse, finger or stylus).

export function Paper({ sketch, tool, children }: { sketch: Sketch; tool: Tool | null; children?: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  /** The finger that is drawing: a second one doesn't count. */
  const pointer = useRef<number | null>(null);
  const drawing = tool !== null;

  useEffect(() => {
    sketch.attach(canvas.current);
    return () => sketch.attach(null);
  }, [sketch]);
  useEffect(() => {
    if (!drawing) return;
    return () => sketch.lift();
  }, [drawing, sketch]);

  const pointsOf = (e: PointerEvent, events: { clientX: number; clientY: number }[]) => {
    const box = e.currentTarget.getBoundingClientRect();
    return events.map((p): [number, number] => [((p.clientX - box.left) / box.width) * PAPER_W, ((p.clientY - box.top) / box.height) * PAPER_H]);
  };

  const onDown = (e: PointerEvent) => {
    if (!tool || e.button !== 0 || pointer.current !== null) return;
    const [[x, y]] = pointsOf(e, [e]);
    if (tool.bucket) {
      const at = (v: number, size: number) => Math.min(size - 1, Math.max(0, Math.floor(v)));
      sketch.draw({ k: "fill", c: tool.color, x: at(x, PAPER_W), y: at(y, PAPER_H) });
      return;
    }
    pointer.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    sketch.pen.down(x, y, tool.color, tool.size);
  };
  const onMove = (e: PointerEvent) => {
    if (ring.current) {
      const box = e.currentTarget.getBoundingClientRect();
      const shown = e.pointerType === "mouse" && !!tool && !tool.bucket;
      ring.current.style.opacity = shown ? "1" : "0";
      ring.current.style.transform = `translate(${e.clientX - box.left}px, ${e.clientY - box.top}px) translate(-50%, -50%)`;
    }
    if (pointer.current !== e.pointerId) return;
    // The browser joins the movements of one frame: all of them, or fast curves turn into corners.
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    sketch.pen.move(pointsOf(e, all.length > 0 ? all : [e]));
  };
  const onUp = (e: PointerEvent) => {
    if (pointer.current !== e.pointerId) return;
    pointer.current = null;
    sketch.release();
  };

  return (
    <div className="rab-paper" data-rab-paper="">
      <canvas
        ref={canvas}
        width={CANVAS_W}
        height={CANVAS_H}
        className={drawing ? "rab-canvas rab-canvas-mine" : "rab-canvas"}
        role="img"
        aria-label="Desenho"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={() => ring.current && (ring.current.style.opacity = "0")}
        data-rab-canvas=""
      />
      {tool && (
        <span
          ref={ring}
          className="rab-ring"
          style={{ width: `${(INK_SIZES[tool.size] / PAPER_W) * 100}%`, background: tool.color === ERASER ? "transparent" : `${INK_COLORS[tool.color]}55` }}
        />
      )}
      {children}
    </div>
  );
}
