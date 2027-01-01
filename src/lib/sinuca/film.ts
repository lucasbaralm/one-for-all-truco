// The film of a shot: the cue swinging, every step of the physics played again on each screen from the same start (see
// physics.ts), and what to draw at any moment of it.

import { type Replay, TIMING } from "./engine";
import { BALL_R, type Knock, POCKETS, type Point, STEP_MS, type Table, playShot } from "./physics";

export interface DrawnBall extends Point {
  /** 1 = on the cloth, down to 0 while it falls. */
  size: number;
  /** Where it is rolling to and how far it rolled, to move the number around it (0 = facing up). */
  dx: number;
  dy: number;
  roll: number;
}
export interface Scene {
  balls: (DrawnBall | null)[];
  /** How far the cue is from the ball while it swings; null = no cue on the table. */
  cue: { back: number; dx: number; dy: number } | null;
}

export interface Film {
  frames: Table[];
  /** Distance each ball rolled up to each frame. */
  rolled: number[][];
  falls: { ball: number; ms: number; from: Point; to: Point }[];
  knocks: Knock[];
  ms: number;
  /** Direction and speed of the shot. */
  dx: number;
  dy: number;
  speed: number;
}

const FALL_MS = 170;

export function shoot(replay: Pick<Replay, "from" | "shot">): Film {
  const { from, shot } = replay;
  const frames: Table[] = [from];
  const rolled: number[][] = [from.map(() => 0)];
  const falls: Film["falls"] = [];
  const knocks: Knock[] = [];
  const r = playShot(from, shot, (table, ms, step) => {
    const before = frames[frames.length - 1];
    const roll = rolled[rolled.length - 1];
    rolled.push(table.map((p, i) => (p && before[i] ? roll[i] + Math.hypot(p.x - before[i]!.x, p.y - before[i]!.y) : roll[i])));
    for (const [i, p] of before.entries()) {
      if (!p || table[i]) continue;
      const to = POCKETS.reduce((a, k) => (Math.hypot(k.x - p.x, k.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? k : a));
      falls.push({ ball: i, ms, from: p, to: { x: to.x, y: to.y } });
    }
    frames.push(table);
    knocks.push(...step);
  });
  const v = Math.hypot(shot.vx, shot.vy) || 1;
  return { frames, rolled, falls, knocks, ms: r.ms, dx: shot.vx / v, dy: shot.vy / v, speed: v };
}

/** From the swing until the next shot can be played: the same time the server waits. */
export const lengthOf = (film: Film) => TIMING.STROKE_MS + film.ms + TIMING.REST_MS;

/** Nothing moving, every number facing up. */
export const still = (table: Table): Scene => ({ balls: table.map((p) => p && { x: p.x, y: p.y, size: 1, dx: 1, dy: 0, roll: 0 }), cue: null });

const HALF = Math.PI * BALL_R;
const soft = (k: number) => k * k * (3 - 2 * k);

/** What the table looks like `t` ms into the film; `final` = the table the server says it ended with. */
export function sceneAt(film: Film, final: Table, t: number): Scene {
  if (t >= lengthOf(film)) return still(final);
  if (t < TIMING.STROKE_MS) {
    // Back slowly, then the hit.
    const k = Math.max(0, t) / TIMING.STROKE_MS;
    const back = k < 0.7 ? 10 + 60 * soft(k / 0.7) : 70 * (1 - (k - 0.7) / 0.3);
    return { ...still(film.frames[0]), cue: { back, dx: film.dx, dy: film.dy } };
  }
  const at = t - TIMING.STROKE_MS;
  const last = film.frames.length - 1;
  const i = Math.min(last, Math.floor(at / STEP_MS));
  const next = Math.min(last, i + 1);
  const k = Math.min(1, at / STEP_MS - i);
  /** 0 while it rolls, up to 1 when the numbers are facing up again. */
  const rest = soft(Math.max(0, Math.min(1, (at - film.ms) / (TIMING.REST_MS * 0.8))));
  const balls = film.frames[i].map((a, ball): DrawnBall | null => {
    const end = final[ball];
    if (!a) {
      const fall = film.falls.find((f) => f.ball === ball);
      const gone = fall ? (at - fall.ms) / FALL_MS : 1;
      if (fall && gone < 1) return { x: fall.from.x + (fall.to.x - fall.from.x) * gone, y: fall.from.y + (fall.to.y - fall.from.y) * gone, size: 1 - gone * 0.75, dx: 1, dy: 0, roll: 0 };
      // Back on the table by the rules: it grows on its spot.
      return end && rest > 0 ? { ...end, size: rest, dx: 1, dy: 0, roll: 0 } : null;
    }
    const b = film.frames[next][ball] ?? a;
    const from = film.frames[Math.max(0, i - 1)][ball] ?? a;
    const [x, y] = [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k];
    const d = Math.hypot(b.x - from.x, b.y - from.y);
    const total = film.rolled[i][ball] + (film.rolled[next][ball] - film.rolled[i][ball]) * k;
    const off = total - Math.round(total / HALF) * HALF;
    return {
      x: rest > 0 && end ? x + (end.x - x) * rest : x,
      y: rest > 0 && end ? y + (end.y - y) * rest : y,
      size: 1,
      dx: d > 0.01 ? (b.x - from.x) / d : 1,
      dy: d > 0.01 ? (b.y - from.y) / d : 0,
      roll: off * (1 - rest),
    };
  });
  return { balls, cue: null };
}
