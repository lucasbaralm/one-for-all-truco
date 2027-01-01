// Physics of Minigolfe: one ball rolling on a hole seen from above. Pure and repeatable: the room server decides the result
// of a putt and every screen replays the SAME putt with this very code, so only the putt travels, not the frames. That is
// why it only uses + - * / Math.sqrt and Math.floor, which give the same bits in every browser (sin and cos may not).
//
// Units: a hole is about 1000 x 500, speeds are units per second. What moves (the pinwheel, the gates) is a function of the
// hole's clock, so a putt carries the instant it was made.

export interface Point {
  x: number;
  y: number;
}

/** A fence inside the green: a straight bar with round ends. */
export interface Bar {
  a: Point;
  b: Point;
}
export type Zone = { x: number; y: number; w: number; h: number } | { cx: number; cy: number; rx: number; ry: number };
export interface Slope {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Which way it goes down, as an acceleration. Stronger than the grass (GRASS_DRAG) = nothing stops there. */
  push: Point;
}
export type Mover =
  /** Paper pinwheel lying on the grass: `arms` arms around `c`, one turn every `turnMs`. */
  | { kind: "mill"; c: Point; arm: number; arms: number; turnMs: number }
  /** A bar (`half` = from its middle to one end) that goes from `from` to `to` and back every `periodMs`. */
  | { kind: "gate"; from: Point; to: Point; half: Point; periodMs: number };

export interface Hole {
  id: string;
  name: string;
  par: number;
  level: "easy" | "medium" | "hard";
  w: number;
  h: number;
  /** The border of the green, a closed polygon. */
  green: readonly Point[];
  tee: Point;
  cup: Point;
  bars?: readonly Bar[];
  sand?: readonly Zone[];
  water?: readonly Zone[];
  slopes?: readonly Slope[];
  bumpers?: readonly { x: number; y: number; r: number }[];
  movers?: readonly Mover[];
}

export const BALL_R = 11;
export const CUP_R = 19;
/** Half of the thickness of a bar, and of the arms and gates. */
export const BAR_R = 8;
export const MOVER_R = 8;
export const MAX_SPEED = 980;
export const MIN_SPEED = 45;
/** Faster than this the ball flies over the cup. */
export const CUP_SPEED = 400;
export const GRASS_DRAG = 330;
const SAND_DRAG = 1500;

const STEP = 1 / 120;
export const STEP_MS = 1000 / 120;
/** No putt lasts longer than this. */
export const MAX_PUTT_MS = 9000;
const MAX_STEPS = Math.round(MAX_PUTT_MS / STEP_MS);
/** Never faster than this (bumpers, slopes): less than one ball radius per step, so nothing is ever jumped over. */
const TOP_SPEED = 1150;
const WALL_BOUNCE = 0.78;
const BUMPER_BOUNCE = 0.95;
const BUMPER_KICK = 430;
/** A moving thing moves the ball at most this much per step, so that it never pushes it through a fence. */
const MAX_NUDGE = 8;
/** A ball that moved less than this in REST_STEPS is resting against something. */
const REST_MOVE = 1;
const REST_STEPS = 60;

const H = 0.7071067811865476;
const EIGHTHS: readonly Point[] = [{ x: 1, y: 0 }, { x: H, y: H }, { x: 0, y: 1 }, { x: -H, y: H }, { x: -1, y: 0 }, { x: -H, y: -H }, { x: 0, y: -1 }, { x: H, y: -H }];
/** tan(11.25 degrees). */
const TAN_EIGHTH = 0.198912367379658;

/** Unit vector after `turn` turns, with no sin or cos: the nearest eighth of a turn plus a small rational rotation. */
export function direction(turn: number): Point {
  const e = (turn - Math.floor(turn)) * 8;
  const k = Math.floor(e + 0.5);
  const u = (e - k) * 2 * TAN_EIGHTH;
  const d = 1 + u * u;
  const c = (1 - u * u) / d;
  const s = (2 * u) / d;
  const a = EIGHTHS[k % 8];
  return { x: a.x * c - a.y * s, y: a.x * s + a.y * c };
}

/** 0 → 1 → 0 at a constant pace; `up` = on the way to 1. */
export function backAndForth(ms: number, periodMs: number): { at: number; up: boolean } {
  const f = ms / periodMs - Math.floor(ms / periodMs);
  return f < 0.5 ? { at: f * 2, up: true } : { at: 2 - f * 2, up: false };
}

export interface MovingBar extends Bar {
  /** Velocity of the bar at a point of it. */
  speedAt: (p: Point) => Point;
}

/** Where every moving bar of a hole is at an instant of the hole's clock. */
export function moversAt(movers: readonly Mover[] | undefined, ms: number): MovingBar[] {
  const out: MovingBar[] = [];
  for (const m of movers ?? []) {
    if (m.kind === "mill") {
      const spin = 6.283185307179586 / (m.turnMs / 1000);
      const speedAt = (p: Point) => ({ x: -(p.y - m.c.y) * spin, y: (p.x - m.c.x) * spin });
      for (let i = 0; i < m.arms; i++) {
        const d = direction(ms / m.turnMs + i / m.arms);
        out.push({ a: m.c, b: { x: m.c.x + d.x * m.arm, y: m.c.y + d.y * m.arm }, speedAt });
      }
    } else {
      const { at, up } = backAndForth(ms, m.periodMs);
      const dx = m.to.x - m.from.x;
      const dy = m.to.y - m.from.y;
      const k = (up ? 2000 : -2000) / m.periodMs;
      const c = { x: m.from.x + dx * at, y: m.from.y + dy * at };
      const v = { x: dx * k, y: dy * k };
      out.push({ a: { x: c.x - m.half.x, y: c.y - m.half.y }, b: { x: c.x + m.half.x, y: c.y + m.half.y }, speedAt: () => v });
    }
  }
  return out;
}

const NONE: MovingBar[] = [];
/** moversAt, without the work when the ball is nowhere near any of them. */
function nearMovers(movers: readonly Mover[], ms: number, x: number, y: number): MovingBar[] {
  for (const m of movers) {
    const c = m.kind === "mill" ? m.c : { x: (m.from.x + m.to.x) / 2, y: (m.from.y + m.to.y) / 2 };
    const reach = MOVER_R + BALL_R + (m.kind === "mill" ? m.arm : Math.sqrt((m.to.x - m.from.x) * (m.to.x - m.from.x) + (m.to.y - m.from.y) * (m.to.y - m.from.y)) / 2 + Math.sqrt(m.half.x * m.half.x + m.half.y * m.half.y));
    if ((x - c.x) * (x - c.x) + (y - c.y) * (y - c.y) < reach * reach) return moversAt(movers, ms);
  }
  return NONE;
}

export function inZone(z: Zone, x: number, y: number): boolean {
  if ("rx" in z) {
    const dx = (x - z.cx) / z.rx;
    const dy = (y - z.cy) / z.ry;
    return dx * dx + dy * dy < 1;
  }
  return x > z.x && x < z.x + z.w && y > z.y && y < z.y + z.h;
}

/** The border and the inner bars, ready to be tested: [ax, ay, dx, dy, length squared, reach]. */
type Wall = readonly [number, number, number, number, number, number];
const wallsOf = new WeakMap<Hole, Wall[]>();
export function staticWalls(hole: Hole): Wall[] {
  let walls = wallsOf.get(hole);
  if (!walls) {
    const wall = (a: Point, b: Point, r: number): Wall => [a.x, a.y, b.x - a.x, b.y - a.y, (b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y), r + BALL_R];
    walls = [...hole.green.map((p, i) => wall(p, hole.green[(i + 1) % hole.green.length], 0)), ...(hole.bars ?? []).map((b) => wall(b.a, b.b, BAR_R))];
    wallsOf.set(hole, walls);
  }
  return walls;
}

/** What the ball hit in a step, for the sounds. */
export type Knock = "wall" | "bumper" | "mover" | null;
export type PuttEnd = "rest" | "cup" | "water";
export interface PuttResult {
  end: Point;
  how: PuttEnd;
  ms: number;
}

const tidy = (n: number) => Math.round(n * 100) / 100;

/**
 * Plays a whole putt made at `at` (the hole's clock, in ms). `frame` (only the screens use it) gets every step: where the
 * ball is, the time since the putt and what it hit.
 */
export function playPutt(hole: Hole, from: Point, vx: number, vy: number, at: number, frame?: (x: number, y: number, ms: number, knock: Knock) => void): PuttResult {
  const walls = staticWalls(hole);
  let { x, y } = from;
  let knock: Knock = null;
  let markX = x;
  let markY = y;
  let far = 0;

  const bounceOffWalls = () => {
    for (let pass = 0; pass < 4; pass++) {
      let touched = false;
      for (const [ax, ay, dx, dy, len2, reach] of walls) {
        let t = ((x - ax) * dx + (y - ay) * dy) / len2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const nx = x - (ax + dx * t);
        const ny = y - (ay + dy * t);
        const d2 = nx * nx + ny * ny;
        if (d2 >= reach * reach || d2 === 0) continue;
        const d = Math.sqrt(d2);
        x += (nx / d) * (reach - d);
        y += (ny / d) * (reach - d);
        const along = (vx * nx + vy * ny) / d;
        if (along < 0) {
          vx -= ((1 + WALL_BOUNCE) * along * nx) / d;
          vy -= ((1 + WALL_BOUNCE) * along * ny) / d;
          if (along < -40) knock = "wall";
        }
        touched = true;
      }
      if (!touched) return;
    }
  };

  for (let step = 1; step <= MAX_STEPS; step++) {
    const ms = step * STEP_MS;
    knock = null;
    x += vx * STEP;
    y += vy * STEP;
    bounceOffWalls();

    for (const b of hole.bumpers ?? []) {
      const nx = x - b.x;
      const ny = y - b.y;
      const reach = b.r + BALL_R;
      const d2 = nx * nx + ny * ny;
      if (d2 >= reach * reach || d2 === 0) continue;
      const d = Math.sqrt(d2);
      x += (nx / d) * (reach - d);
      y += (ny / d) * (reach - d);
      const along = (vx * nx + vy * ny) / d;
      if (along < 0) {
        // It gives back what it got, and never less than a good kick.
        const out = -along * BUMPER_BOUNCE > BUMPER_KICK ? -along * BUMPER_BOUNCE : BUMPER_KICK;
        vx += ((out - along) * nx) / d;
        vy += ((out - along) * ny) / d;
        knock = "bumper";
      }
    }

    if (hole.movers) {
      for (const m of nearMovers(hole.movers, at + ms, x, y)) {
        const dx = m.b.x - m.a.x;
        const dy = m.b.y - m.a.y;
        let t = ((x - m.a.x) * dx + (y - m.a.y) * dy) / (dx * dx + dy * dy);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const q = { x: m.a.x + dx * t, y: m.a.y + dy * t };
        const nx = x - q.x;
        const ny = y - q.y;
        const reach = MOVER_R + BALL_R;
        const d2 = nx * nx + ny * ny;
        if (d2 >= reach * reach || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const out = reach - d > MAX_NUDGE ? MAX_NUDGE : reach - d;
        x += (nx / d) * out;
        y += (ny / d) * out;
        const v = m.speedAt(q);
        const along = ((vx - v.x) * nx + (vy - v.y) * ny) / d;
        if (along < 0) {
          vx -= ((1 + WALL_BOUNCE) * along * nx) / d;
          vy -= ((1 + WALL_BOUNCE) * along * ny) / d;
          if (along < -40) knock = "mover";
        }
      }
      // The fences have the last word: a gate can squeeze the ball, never push it out of the green.
      bounceOffWalls();
    }

    let drag = GRASS_DRAG;
    for (const z of hole.sand ?? []) if (inZone(z, x, y)) drag = SAND_DRAG;
    for (const s of hole.slopes ?? []) {
      if (x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h) {
        vx += s.push.x * STEP;
        vy += s.push.y * STEP;
      }
    }
    const v = Math.sqrt(vx * vx + vy * vy);
    let left = v - drag * STEP;
    if (left > TOP_SPEED) left = TOP_SPEED;
    const k = left > 0 ? left / v : 0;
    vx *= k;
    vy *= k;

    frame?.(x, y, ms, knock);
    const cx = x - hole.cup.x;
    const cy = y - hole.cup.y;
    if (left < CUP_SPEED && cx * cx + cy * cy < CUP_R * CUP_R) return { end: { ...hole.cup }, how: "cup", ms: Math.round(ms) };
    for (const z of hole.water ?? []) if (inZone(z, x, y)) return { end: { x: tidy(x), y: tidy(y) }, how: "water", ms: Math.round(ms) };

    // Stopped, or pressed against something with nowhere to go. The top of a climb does not count: over REST_STEPS a ball
    // that is about to roll back moves more than REST_MOVE.
    const mx = x - markX;
    const my = y - markY;
    if (mx * mx + my * my > far) far = mx * mx + my * my;
    if (step % REST_STEPS === 0) {
      if (far < REST_MOVE * REST_MOVE) return { end: { x: tidy(x), y: tidy(y) }, how: "rest", ms: Math.round(ms) };
      markX = x;
      markY = y;
      far = 0;
    }
    if (vx === 0 && vy === 0 && !(hole.slopes ?? []).some((s) => strong(s) && x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h)) {
      return { end: { x: tidy(x), y: tidy(y) }, how: "rest", ms: Math.round(ms) };
    }
  }
  return { end: { x: tidy(x), y: tidy(y) }, how: "rest", ms: MAX_PUTT_MS };
}

/** A slope where nothing stops. */
export const strong = (s: Slope) => s.push.x * s.push.x + s.push.y * s.push.y > GRASS_DRAG * GRASS_DRAG;

/** A putt as it can be played: whole numbers and never stronger than MAX_SPEED. null = nothing there. */
export function tidyPutt(vx: unknown, vy: unknown): Point | null {
  if (typeof vx !== "number" || typeof vy !== "number" || !Number.isFinite(vx) || !Number.isFinite(vy)) return null;
  const v = Math.sqrt(vx * vx + vy * vy);
  if (v < MIN_SPEED || !Number.isFinite(v)) return null;
  const k = v > MAX_SPEED ? MAX_SPEED / v : 1;
  return { x: Math.round(vx * k), y: Math.round(vy * k) };
}

/** Is the point on the grass (inside the border)? */
export function onGreen(hole: Hole, x: number, y: number): boolean {
  let inside = false;
  const g = hole.green;
  for (let i = 0, j = g.length - 1; i < g.length; j = i++) {
    if (g[i].y > y !== g[j].y > y && x < ((g[j].x - g[i].x) * (y - g[i].y)) / (g[j].y - g[i].y) + g[i].x) inside = !inside;
  }
  return inside;
}
