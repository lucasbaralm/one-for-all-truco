// The robots of Minigolfe: they try many putts in their heads (the same physics as the game) and then the hand shakes a
// little. The level is how many putts they try and how much it shakes. Runs inside the Worker: keep it under ~60 ms.

import type { BotLevel } from "@/lib/roomkit/seats";
import { BAR_R, BALL_R, GRASS_DRAG, Hole, MAX_SPEED, MIN_SPEED, Point, inZone, onGreen, playPutt, staticWalls } from "./physics";

interface Skill {
  directions: number;
  powers: readonly number[];
  /** Shake of the hand: angle in radians and power as a fraction. */
  angle: number;
  power: number;
  /** How many of the best putts are tried again with a shaky hand, and how many times each. */
  finalists: number;
  retries: number;
}
export const SKILL: Record<BotLevel, Skill> = {
  easy: { directions: 14, powers: [0.45, 0.8], angle: 0.16, power: 0.24, finalists: 1, retries: 0 },
  medium: { directions: 30, powers: [0.35, 0.55, 0.75, 0.95], angle: 0.085, power: 0.15, finalists: 3, retries: 3 },
  hard: { directions: 48, powers: [0.3, 0.45, 0.6, 0.75, 0.88, 1], angle: 0.045, power: 0.085, finalists: 6, retries: 4 },
};

const CELL = 20;
interface Field {
  cols: number;
  rows: number;
  /** Walking distance to the cup from each cell, around fences and water; Infinity = no way. */
  dist: Float64Array;
}
const fields = new WeakMap<Hole, Field>();

/** How far the cup is from everywhere, walking: worked out once per hole. */
export function fieldOf(hole: Hole): Field {
  const known = fields.get(hole);
  if (known) return known;
  const cols = Math.ceil(hole.w / CELL);
  const rows = Math.ceil(hole.h / CELL);
  const cost = new Float64Array(cols * rows);
  const walls = staticWalls(hole);
  for (let i = 0; i < cost.length; i++) {
    const x = ((i % cols) + 0.5) * CELL;
    const y = (Math.floor(i / cols) + 0.5) * CELL;
    const blocked =
      !onGreen(hole, x, y) ||
      (hole.water ?? []).some((z) => inZone(z, x, y)) ||
      walls.some(([ax, ay, dx, dy, len2, reach]) => {
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
        return Math.hypot(x - ax - dx * t, y - ay - dy * t) < reach - BALL_R + (reach > BALL_R ? BAR_R / 2 : 4);
      }) ||
      (hole.bumpers ?? []).some((b) => Math.hypot(x - b.x, y - b.y) < b.r + BALL_R);
    cost[i] = blocked ? Infinity : (hole.sand ?? []).some((z) => inZone(z, x, y)) ? 2.2 : 1;
  }
  const dist = new Float64Array(cols * rows).fill(Infinity);
  const start = Math.floor(hole.cup.y / CELL) * cols + Math.floor(hole.cup.x / CELL);
  dist[start] = 0;
  // Relaxes from the cup outwards; the queue may visit a cell again when a shorter way shows up.
  const queue = [start];
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    const cx = i % cols;
    const cy = Math.floor(i / cols);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const j = ny * cols + nx;
        const d = dist[i] + (dx && dy ? 1.4142 : 1) * CELL * cost[j];
        if (d < dist[j] - 0.01) {
          dist[j] = d;
          queue.push(j);
        }
      }
    }
  }
  const field = { cols, rows, dist };
  fields.set(hole, field);
  return field;
}

/** Walking distance to the cup from a point. */
export function distanceToCup(hole: Hole, at: Point): number {
  const { cols, rows, dist } = fieldOf(hole);
  const cx = Math.floor(at.x / CELL);
  const cy = Math.floor(at.y / CELL);
  let best = Infinity;
  for (let y = Math.max(0, cy - 1); y <= Math.min(rows - 1, cy + 1); y++) {
    for (let x = Math.max(0, cx - 1); x <= Math.min(cols - 1, cx + 1); x++) {
      best = Math.min(best, dist[y * cols + x] + Math.hypot((x + 0.5) * CELL - at.x, (y + 0.5) * CELL - at.y));
    }
  }
  return Number.isFinite(best) ? best : 2000;
}

/** About how many putts are still needed after this one (0 = in the cup). */
function value(hole: Hole, from: Point, v: Point, at: number): number {
  const r = playPutt(hole, from, v.x, v.y, at);
  if (r.how === "cup") return 0;
  if (r.how === "water") return 2 + distanceToCup(hole, from) / 500;
  return 1 + distanceToCup(hole, r.end) / 500 + ((hole.sand ?? []).some((z) => inZone(z, r.end.x, r.end.y)) ? 0.4 : 0);
}

const shake = (rng: () => number) => (rng() + rng() + rng()) / 1.5 - 1;
const speedFor = (distance: number) => Math.min(MAX_SPEED, Math.max(MIN_SPEED * 2, Math.sqrt(2 * GRASS_DRAG * distance)));

/** The putt a robot makes from where its ball is. `at` = the hole's clock when it will putt. */
export function choosePutt(hole: Hole, from: Point, at: number, level: BotLevel, rng: () => number): Point {
  const skill = SKILL[level];
  const polar = (angle: number, speed: number) => ({ angle, speed, x: Math.cos(angle) * speed, y: Math.sin(angle) * speed });
  const straight = Math.atan2(hole.cup.y - from.y, hole.cup.x - from.x);
  const reach = Math.hypot(hole.cup.x - from.x, hole.cup.y - from.y);
  const tries = [-0.02, 0, 0.02].flatMap((a) => [60, 160].map((more) => polar(straight + a, speedFor(reach + more))));
  const turn = rng();
  for (let i = 0; i < skill.directions; i++) {
    for (const power of skill.powers) tries.push(polar(((i + turn) / skill.directions) * Math.PI * 2, power * MAX_SPEED));
  }
  const ranked = tries.map((t) => ({ t, v: value(hole, from, t, at) })).sort((a, b) => a.v - b.v);
  const shaky = (t: { angle: number; speed: number }) => polar(t.angle + shake(rng) * skill.angle, Math.min(MAX_SPEED, t.speed * (1 + shake(rng) * skill.power)));
  let best = ranked[0];
  if (skill.retries > 0) {
    // A putt that only works with a perfect hand is worse than a solid one.
    const solid = ranked.slice(0, skill.finalists).map(({ t, v }) => {
      let sum = v;
      for (let i = 0; i < skill.retries; i++) sum += value(hole, from, shaky(t), at);
      return { t, v: sum };
    });
    best = solid.reduce((a, b) => (b.v < a.v ? b : a));
  }
  const out = shaky(best.t);
  const v = Math.hypot(out.x, out.y);
  const k = v < MIN_SPEED + 5 ? (MIN_SPEED + 5) / v : 1;
  return { x: Math.round(out.x * k), y: Math.round(out.y * k) };
}
