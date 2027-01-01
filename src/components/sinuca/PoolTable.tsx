"use client";

import { type PointerEvent, type Ref, useCallback, useImperativeHandle, useRef, useState } from "react";
import { EDGE, dragAim, guideOf, holdOnTable, sizeOf, tapAim, toTable } from "@/lib/sinuca/aim";
import type { Hand } from "@/lib/sinuca/engine";
import type { Scene } from "@/lib/sinuca/film";
import { BALL_R, HEAD_X, type Point, TABLE_H, TABLE_W, type Table, isFree } from "@/lib/sinuca/physics";
import { BallArt } from "./Ball";
import { TableArt } from "./TableArt";

// The table: the balls (moved by hand on every picture, outside React), my aim and the finger on it.

export interface PoolTableHandle {
  draw: (scene: Scene) => void;
}

interface PoolTableProps {
  ref: Ref<PoolTableHandle>;
  table: Table;
  standing: boolean;
  width: number;
  height: number;
  /** I can aim now. */
  active: boolean;
  aim: Point;
  onAim: (aim: Point) => void;
  /** 0 to 1 while I pull the force bar. */
  power: number;
  hand: Hand;
  onPlace: (at: Point) => void;
  /** Balls I may touch first. */
  targets: readonly number[];
  /** Draws a ring around the targets (while any ball will do, it would only be noise). */
  hint: boolean;
}

const ALL = Array.from({ length: 16 }, (_, i) => i);
/** Less than this (px) is a tap. */
const TAP_PX = 6;
const CUE_LENGTH = 460;

/** The cue, lying along +x behind (0, 0): the tip is `back` units away from the ball. */
function CueStick({ back = 0 }: { back?: number }) {
  return (
    <g transform={`translate(${-(BALL_R + 5 + back)} 0)`}>
      <polygon points={`0,-3.2 0,3.2 ${-CUE_LENGTH},7 ${-CUE_LENGTH},-7`} fill="#e3bd84" stroke="#7b4f22" strokeWidth={1} />
      <polygon points={`${-CUE_LENGTH * 0.6},-5.5 ${-CUE_LENGTH * 0.6},5.5 ${-CUE_LENGTH},7 ${-CUE_LENGTH},-7`} fill="#5a2514" />
      <rect x={-12} y={-3.2} width={9} height={6.4} fill="#fdfaf0" />
      <rect x={-3.5} y={-3} width={3.5} height={6} fill="#3a7bd5" />
    </g>
  );
}
const degrees = (v: Point) => (Math.atan2(v.y, v.x) * 180) / Math.PI;

export function PoolTable({ ref, table, standing, width, height, active, aim, onAim, power, hand, onPlace, targets, hint }: PoolTableProps) {
  const svg = useRef<SVGSVGElement>(null);
  const balls = useRef<(SVGGElement | null)[]>([]);
  const shadows = useRef<(SVGCircleElement | null)[]>([]);
  const swing = useRef<SVGGElement>(null);
  const drag = useRef<{ id: number; what: "aim" | "cue"; at: Point; aim: Point; px: Point; moved: boolean; off: Point } | null>(null);
  /** Where the finger is holding the cue ball, when it can't stay there. */
  const [holding, setHeld] = useState<{ at: Point; ok: boolean } | null>(null);
  // Out of time with the ball in hand: the finger holds nothing any more.
  const held = active ? holding : null;

  const draw = useCallback((scene: Scene) => {
    for (const i of ALL) {
      const node = balls.current[i];
      const shadow = shadows.current[i];
      if (!node || !shadow) continue;
      const b = scene.balls[i];
      node.style.display = shadow.style.display = b ? "" : "none";
      if (!b) continue;
      node.setAttribute("transform", `translate(${b.x.toFixed(2)} ${b.y.toFixed(2)}) scale(${b.size.toFixed(3)})`);
      shadow.setAttribute("transform", `translate(${(b.x + 3).toFixed(2)} ${(b.y + 4).toFixed(2)}) scale(${b.size.toFixed(3)})`);
      const spot = node.querySelector(".sinuca-spot")!;
      if (b.roll === 0) spot.removeAttribute("transform");
      else {
        const a = (Math.atan2(b.dy, b.dx) * 180) / Math.PI;
        const turn = b.roll / BALL_R;
        const far = Math.sin(turn) * BALL_R * 0.8;
        spot.setAttribute("transform", `translate(${(b.dx * far).toFixed(2)} ${(b.dy * far).toFixed(2)}) rotate(${a.toFixed(1)}) scale(${Math.max(0.12, Math.cos(turn)).toFixed(2)} 1) rotate(${(-a).toFixed(1)})`);
      }
    }
    const cue = scene.balls[0];
    if (swing.current) {
      swing.current.style.display = scene.cue && cue ? "" : "none";
      if (scene.cue && cue) swing.current.setAttribute("transform", `translate(${cue.x} ${cue.y}) rotate(${degrees({ x: scene.cue.dx, y: scene.cue.dy })}) translate(${-scene.cue.back} 0)`);
    }
  }, []);
  useImperativeHandle(ref, () => ({ draw }), [draw]);

  const pointOf = (e: PointerEvent): Point => {
    const box = svg.current!.getBoundingClientRect();
    const { w } = sizeOf(standing);
    const k = w / box.width;
    return toTable({ x: (e.clientX - box.left) * k, y: (e.clientY - box.top) * k }, standing);
  };

  const cue = table[0]!;
  const down = (e: PointerEvent) => {
    if (!active || drag.current || e.button !== 0) return;
    const at = pointOf(e);
    // At least a finger wide, however small the table is.
    const reach = Math.max(BALL_R * 2, (26 * sizeOf(standing).w) / width);
    const grabs = hand !== null && Math.hypot(at.x - cue.x, at.y - cue.y) <= reach;
    drag.current = { id: e.pointerId, what: grabs ? "cue" : "aim", at, aim, px: { x: e.clientX, y: e.clientY }, moved: false, off: { x: cue.x - at.x, y: cue.y - at.y } };
    svg.current!.setPointerCapture(e.pointerId);
    if (grabs) setHeld({ at: cue, ok: true });
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !active) return;
    const at = pointOf(e);
    if (d.what === "cue") {
      const to = holdOnTable({ x: at.x + d.off.x, y: at.y + d.off.y }, hand === "line");
      const ok = isFree(table, to);
      setHeld({ at: to, ok });
      if (ok) onPlace(to);
      return;
    }
    if (!d.moved && Math.hypot(e.clientX - d.px.x, e.clientY - d.px.y) < TAP_PX) return;
    d.moved = true;
    onAim(dragAim(cue, d, at));
  };
  const up = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    setHeld(null);
    if (active && d.what === "aim" && !d.moved && e.type === "pointerup" && Math.hypot(d.at.x - cue.x, d.at.y - cue.y) > BALL_R) onAim(tapAim(cue, d.at));
  };

  const size = sizeOf(standing);
  const guide = active && !held ? guideOf(table, aim) : null;
  const wrong = guide !== null && guide.ball !== null && !targets.includes(guide.ball);
  const line = (from: Point, v: Point, long: number) => ({ x1: from.x, y1: from.y, x2: from.x + v.x * long, y2: from.y + v.y * long });

  return (
    <svg
      ref={svg}
      viewBox={`0 0 ${size.w} ${size.h}`}
      width={width}
      height={height}
      className={`sinuca-table ${active ? "is-active" : ""} ${width / size.w < 0.56 ? "is-small" : ""}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      data-sinuca-table=""
      data-standing={standing}
      data-active={active}
      data-aim={active ? degrees(aim).toFixed(2) : undefined}
      data-guide={guide ? (guide.ball ?? "rail") : undefined}
      role="img"
      aria-label="Mesa de sinuca"
    >
      <g transform={standing ? `matrix(0 -1 1 0 ${EDGE} ${EDGE + TABLE_W})` : `translate(${EDGE} ${EDGE})`}>
        <TableArt />
        {active && hand === "line" && <rect x={0} y={0} width={HEAD_X} height={TABLE_H} fill="#fff" opacity={0.08} />}

        <clipPath id="sinuca-cloth">
          <rect width={TABLE_W} height={TABLE_H} />
        </clipPath>
        {guide && (
          <g className="sinuca-guide" clipPath="url(#sinuca-cloth)" stroke={wrong ? "#ffb4a8" : "#fff"} fill="none" strokeWidth={2.4} strokeLinecap="round">
            <line x1={cue.x} y1={cue.y} x2={guide.to.x} y2={guide.to.y} strokeOpacity={0.75} strokeDasharray="10 8" />
            <circle cx={guide.to.x} cy={guide.to.y} r={BALL_R - 1} strokeOpacity={0.9} />
            {wrong && <path d={`M${guide.to.x - 6} ${guide.to.y - 6} l12 12 m0 -12 l-12 12`} stroke="#ff5a43" strokeWidth={4} />}
            {guide.target && <line {...line(table[guide.ball!]!, guide.target, 120)} strokeWidth={3.4} />}
            <line {...line(guide.to, guide.after, 60)} strokeOpacity={0.45} />
          </g>
        )}

        {ALL.map((i) => (
          <circle key={i} ref={(n) => void (shadows.current[i] = n)} r={BALL_R} fill="#000" opacity={0.28} />
        ))}
        {active && hint && targets.map((b) => (table[b] ? <circle key={b} className="sinuca-target" cx={table[b]!.x} cy={table[b]!.y} r={BALL_R + 4} /> : null))}
        {active && hand && !held && <circle className="sinuca-hand" cx={cue.x} cy={cue.y} r={BALL_R + 9} />}
        {held && <circle cx={held.at.x} cy={held.at.y} r={BALL_R + 16} fill={held.ok ? "#fff" : "#ff5a43"} fillOpacity={0.25} stroke={held.ok ? "#fff" : "#ff5a43"} strokeWidth={3} data-sinuca-held={held.ok ? "ok" : "no"} />}
        {ALL.map((i) => (
          <g key={i} ref={(n) => void (balls.current[i] = n)} data-ball={i}>
            <BallArt ball={i} turned={standing} />
          </g>
        ))}
        {held && !held.ok && <circle cx={held.at.x} cy={held.at.y} r={BALL_R} fill="#ff5a43" opacity={0.75} />}
        {active && !held && (
          <g transform={`translate(${cue.x} ${cue.y}) rotate(${degrees(aim)})`} pointerEvents="none">
            <CueStick back={4 + power * 95} />
          </g>
        )}
        <g ref={swing} pointerEvents="none" style={{ display: "none" }}>
          <CueStick />
        </g>
      </g>
    </svg>
  );
}
