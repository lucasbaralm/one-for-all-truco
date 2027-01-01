// From the finger to the shot: how the table is turned and how big it is on the screen, the guide line and the force.
// Pure, so the two ways of looking at the table can be tested.

import { BALL_R, HEAD_X, MAX_SPEED, MIN_SPEED, type Point, RAIL_BOUNCE, RAIL_SLIDE, TABLE_H, TABLE_W, type Table } from "./physics";

/** The wooden border around the cloth, in units of the table. */
export const EDGE = 46;
/** `standing` = turned a quarter, the break goes up (phones). */
export const sizeOf = (standing: boolean) => (standing ? { w: TABLE_H + EDGE * 2, h: TABLE_W + EDGE * 2 } : { w: TABLE_W + EDGE * 2, h: TABLE_H + EDGE * 2 });

/** Point of the table → point of the picture. */
export const toPicture = (p: Point, standing: boolean): Point => (standing ? { x: EDGE + p.y, y: EDGE + TABLE_W - p.x } : { x: EDGE + p.x, y: EDGE + p.y });
export const toTable = (p: Point, standing: boolean): Point => (standing ? { x: TABLE_W + EDGE - p.y, y: p.x - EDGE } : { x: p.x - EDGE, y: p.y - EDGE });

export interface Layout {
  /** The two sides beside the table, or above it. */
  panels: "sides" | "top";
  standing: boolean;
  /** Of the picture, in pixels. */
  width: number;
  height: number;
  /** There is room left for the history: under my card, or under the table. */
  feed: boolean;
}
/** Space (px) around the picture. Must match sinuca.css. */
export const ROOM = { panel: 176, gap: 8, top: 54, slider: 50 };

/** The arrangement with the biggest table for a stage of w x h pixels. */
export function layoutFor(w: number, h: number): Layout {
  let best: Layout | null = null;
  for (const panels of ["top", "sides"] as const) {
    const free = {
      w: w - ROOM.slider - ROOM.gap - (panels === "sides" ? 2 * (ROOM.panel + ROOM.gap) : 0),
      h: h - (panels === "top" ? ROOM.top + ROOM.gap : 0),
    };
    for (const standing of [false, true]) {
      const size = sizeOf(standing);
      const scale = Math.max(0.1, Math.min(free.w / size.w, free.h / size.h));
      if (!best || size.w * scale * size.h * scale > best.width * best.height * 1.02) {
        const height = Math.floor(size.h * scale);
        best = { panels, standing, width: Math.floor(size.w * scale), height, feed: panels === "sides" || free.h - height > 120 };
      }
    }
  }
  return best!;
}

const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
export const unit = (v: Point): Point => {
  const d = Math.hypot(v.x, v.y);
  return d > 0 ? { x: v.x / d, y: v.y / d } : { x: 1, y: 0 };
};
export const rotate = (v: Point, angle: number): Point => ({ x: v.x * Math.cos(angle) - v.y * Math.sin(angle), y: v.x * Math.sin(angle) + v.y * Math.cos(angle) });

/** Closer than this to the cue ball a finger would turn the aim too fast. */
const LEVER = 70;

/**
 * Dragging turns the aim by the angle the finger went around the cue ball, so it doesn't matter where the drag began, and
 * far from the ball it is finer. `start` is where the drag began, with the aim it had then.
 */
export function dragAim(cue: Point, start: { at: Point; aim: Point }, now: Point): Point {
  const [a, b] = [minus(start.at, cue), minus(now, cue)];
  const near = Math.min(Math.hypot(a.x, a.y), Math.hypot(b.x, b.y));
  const angle = Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);
  return unit(rotate(start.aim, near < LEVER ? (angle * near) / LEVER : angle));
}
/** A tap points at the place. */
export const tapAim = (cue: Point, at: Point): Point => unit(minus(at, cue));

/** 0 to 1 on the slider → speed of the cue ball: fine at the bottom, all of it at the top. */
export const POWER_MIN = 0.03;
export const speedOf = (power: number) => MIN_SPEED * 1.5 + (MAX_SPEED - MIN_SPEED * 1.5) * Math.max(0, Math.min(1, power)) ** 1.95;

export interface Guide {
  /** Where the cue ball is when it touches something. */
  to: Point;
  /** What it touches; null = a rail. */
  ball: number | null;
  /** Where the touched ball goes, and where the cue ball goes from there (0 to 1 long: how much of the speed they take). */
  target: Point | null;
  after: Point;
}

/** The line of the aim: straight to the first ball or rail, and a hint of what follows. */
export function guideOf(table: Table, aim: Point): Guide {
  const cue = table[0]!;
  let far = Infinity;
  let axis: "x" | "y" = "x";
  const rail = (d: number, which: "x" | "y") => {
    if (d < far) [far, axis] = [Math.max(0, d), which];
  };
  if (aim.x > 0) rail((TABLE_W - BALL_R - cue.x) / aim.x, "x");
  if (aim.x < 0) rail((BALL_R - cue.x) / aim.x, "x");
  if (aim.y > 0) rail((TABLE_H - BALL_R - cue.y) / aim.y, "y");
  if (aim.y < 0) rail((BALL_R - cue.y) / aim.y, "y");
  let ball: number | null = null;
  for (const [i, p] of table.entries()) {
    if (!p || i === 0) continue;
    const d = minus(p, cue);
    const along = d.x * aim.x + d.y * aim.y;
    const gap = 4 * BALL_R * BALL_R - (d.x * d.x + d.y * d.y - along * along);
    if (along <= 0 || gap <= 0) continue;
    const at = Math.max(0, along - Math.sqrt(gap));
    if (at < far) [far, ball] = [at, i];
  }
  const to = { x: cue.x + aim.x * far, y: cue.y + aim.y * far };
  if (ball === null) return { to, ball, target: null, after: axis === "x" ? { x: -aim.x * RAIL_BOUNCE, y: aim.y * RAIL_SLIDE } : { x: aim.x * RAIL_SLIDE, y: -aim.y * RAIL_BOUNCE } };
  const n = unit(minus(table[ball]!, to));
  const k = aim.x * n.x + aim.y * n.y;
  return { to, ball, target: { x: n.x * k, y: n.y * k }, after: { x: aim.x - n.x * k, y: aim.y - n.y * k } };
}

/** Keeps a ball in hand on the cloth (and behind the line in the break) while the finger wanders. */
export const holdOnTable = (p: Point, behindLine: boolean): Point => ({
  x: Math.max(BALL_R, Math.min(behindLine ? HEAD_X : TABLE_W - BALL_R, p.x)),
  y: Math.max(BALL_R, Math.min(TABLE_H - BALL_R, p.y)),
});

/** Where the aim starts: at the closest ball I may touch, better one with nothing in the way. */
export function firstAim(table: Table, targets: readonly number[]): Point {
  const cue = table[0]!;
  let best: { aim: Point; d: number } | null = null;
  for (const b of targets) {
    const p = table[b];
    if (!p) continue;
    const aim = tapAim(cue, p);
    const d = Math.hypot(p.x - cue.x, p.y - cue.y) + (guideOf(table, aim).ball === b ? 0 : 10_000);
    if (!best || d < best.d) best = { aim, d };
  }
  return best?.aim ?? { x: 1, y: 0 };
}
