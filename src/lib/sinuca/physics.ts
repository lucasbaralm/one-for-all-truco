// Physics of Sinuca: 16 balls on a cloth with six pockets. Pure and repeatable: the room server decides the result of a
// shot and every screen replays the SAME shot with this very code, so only the shot travels, not the frames. That is why
// it only uses + - * / and sqrt, which give the same bits in every browser (sin and cos may not).
//
// The time goes in fixed steps, and inside each one the exact instant of every touch is found: a fast ball never goes
// through another one, and a cut ball leaves by the angle the guide line promised.
//
// Units: the cloth is 1000 x 500, speeds are units per second. The rack is on the right, the cue ball starts on the left.

export const TABLE_W = 1000;
export const TABLE_H = 500;
export const BALL_R = 14;
export const MAX_SPEED = 4400;
export const MIN_SPEED = 60;
/** The break is played from behind this line. */
export const HEAD_X = 250;
export const HEAD_SPOT = { x: 210, y: 250 } as const;
export const FOOT_SPOT = { x: 730, y: 250 } as const;

export interface Point {
  x: number;
  y: number;
}
/** By number: 0 is the cue ball (always on the table between shots), null = pocketed. */
export type Table = (Point | null)[];
export interface Shot {
  vx: number;
  vy: number;
}

const COUNT = 16;
const DT = 1 / 120;
export const STEP_MS = 1000 * DT;
/** No shot moves for longer than this. */
export const MAX_MS = 9000;
const MAX_STEPS = Math.round(MAX_MS / STEP_MS);
const MAX_TOUCHES_PER_STEP = 260;
/** Slowing down: a fixed part (rolling) and one that grows with the speed. */
const DRAG = 80;
const DRAG_V = 0.4;
const BALL_BOUNCE = 0.98;
export const RAIL_BOUNCE = 0.76;
/** What is left of the speed along the rail. */
export const RAIL_SLIDE = 0.94;

/** The rails end this far from each corner, and this far from the middle of the long side. */
const CORNER = 42;
const MIDDLE = 33;
/** The rounded ends of the rails (the jaws of the pockets). */
const JAW_R = 4;
const JAW_REACH = BALL_R + JAW_R;

export interface Pocket extends Point {
  /** A ball falls when its center gets this close. */
  r: number;
}
const mid = TABLE_W / 2;
export const POCKETS: readonly Pocket[] = [
  { x: -6, y: -6, r: 34 },
  { x: mid, y: -14, r: 26 },
  { x: TABLE_W + 6, y: -6, r: 34 },
  { x: -6, y: TABLE_H + 6, r: 34 },
  { x: mid, y: TABLE_H + 14, r: 26 },
  { x: TABLE_W + 6, y: TABLE_H + 6, r: 34 },
];
/** The straight part of the rails: from, to. The top one is mirrored at the bottom, the left one at the right. */
export const LONG_RAILS = [
  [CORNER, mid - MIDDLE],
  [mid + MIDDLE, TABLE_W - CORNER],
] as const;
export const SHORT_RAIL = [CORNER, TABLE_H - CORNER] as const;
const JAWS: readonly Point[] = [
  ...[-JAW_R, TABLE_H + JAW_R].flatMap((y) => LONG_RAILS.flatMap(([a, b]) => [{ x: a, y }, { x: b, y }])),
  ...[-JAW_R, TABLE_W + JAW_R].flatMap((x) => [{ x, y: SHORT_RAIL[0] }, { x, y: SHORT_RAIL[1] }]),
];

const onLongRail = (x: number) => (x >= LONG_RAILS[0][0] && x <= LONG_RAILS[0][1]) || (x >= LONG_RAILS[1][0] && x <= LONG_RAILS[1][1]);
const onShortRail = (y: number) => y >= SHORT_RAIL[0] && y <= SHORT_RAIL[1];
const dist2 = (a: Point, b: Point) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);
const tidy = (n: number) => Math.round(n * 100) / 100;

export interface Knock {
  ms: number;
  what: "ball" | "rail" | "pocket";
  speed: number;
}
export interface ShotResult {
  /** Where everything stopped. The cue ball is null when it was pocketed: the rules put it back. */
  table: Table;
  /** The first ball the cue ball touched. */
  first: number | null;
  /** In the order they fell; the cue ball (0) included. */
  pocketed: number[];
  /** Something touched a rail after the first touch. */
  rail: boolean;
  /** How many balls (not the cue ball) touched a rail. */
  railed: number;
  ms: number;
}

/**
 * Plays the whole shot. `frame` (only the screens use it) gets every step: where the balls are and the knocks of that step.
 */
export function playShot(table: Table, shot: Shot, frame?: (table: Table, ms: number, knocks: Knock[]) => void): ShotResult {
  const x = new Float64Array(COUNT);
  const y = new Float64Array(COUNT);
  const vx = new Float64Array(COUNT);
  const vy = new Float64Array(COUNT);
  const here: number[] = [];
  for (let i = 0; i < COUNT; i++) {
    const p = table[i];
    if (!p) continue;
    x[i] = p.x;
    y[i] = p.y;
    here.push(i);
  }
  vx[0] = shot.vx;
  vy[0] = shot.vy;
  let first: number | null = null;
  let rail = false;
  const railed = new Set<number>();
  const pocketed: number[] = [];
  let knocks: Knock[] = [];
  let steps = 0;
  const reach2 = 4 * BALL_R * BALL_R;

  const railTouch = (i: number, speed: number) => {
    if (first !== null) rail = true;
    if (i !== 0) railed.add(i);
    knocks.push({ ms: steps * STEP_MS, what: "rail", speed });
  };

  while (steps < MAX_STEPS) {
    steps++;
    knocks = [];
    let left = DT;
    for (let touches = 0; ; touches++) {
      // The next thing to happen in what is left of this step.
      let t = left;
      let kind = 0; // 1 ball, 2 long rail, 3 short rail, 4 jaw, 5 pocket
      let a = -1;
      let b = -1;
      if (touches < MAX_TOUCHES_PER_STEP) {
        for (let m = 0; m < here.length; m++) {
          const i = here[m];
          const moving = vx[i] !== 0 || vy[i] !== 0;
          if (moving) {
            const far = 60 + BALL_R;
            if (vy[i] < 0 ? y[i] < far : vy[i] > 0 && y[i] > TABLE_H - far) {
              const at = Math.max(0, ((vy[i] < 0 ? BALL_R : TABLE_H - BALL_R) - y[i]) / vy[i]);
              if (at < t && onLongRail(x[i] + vx[i] * at)) [t, kind, a] = [at, 2, i];
            }
            if (vx[i] < 0 ? x[i] < far : vx[i] > 0 && x[i] > TABLE_W - far) {
              const at = Math.max(0, ((vx[i] < 0 ? BALL_R : TABLE_W - BALL_R) - x[i]) / vx[i]);
              if (at < t && onShortRail(y[i] + vy[i] * at)) [t, kind, a] = [at, 3, i];
            }
            if (y[i] < far || y[i] > TABLE_H - far) {
              const v2 = vx[i] * vx[i] + vy[i] * vy[i];
              for (let k = 0; k < JAWS.length; k++) {
                const at = meet(x[i] - JAWS[k].x, y[i] - JAWS[k].y, vx[i], vy[i], v2, JAW_REACH * JAW_REACH);
                if (at < t) [t, kind, a, b] = [at, 4, i, k];
              }
              for (let k = 0; k < POCKETS.length; k++) {
                const at = meet(x[i] - POCKETS[k].x, y[i] - POCKETS[k].y, vx[i], vy[i], v2, POCKETS[k].r * POCKETS[k].r);
                if (at < t) [t, kind, a, b] = [at, 5, i, k];
              }
            }
          }
          for (let q = m + 1; q < here.length; q++) {
            const j = here[q];
            if (!moving && vx[j] === 0 && vy[j] === 0) continue;
            const dx = x[j] - x[i];
            const dy = y[j] - y[i];
            const wx = vx[j] - vx[i];
            const wy = vy[j] - vy[i];
            const at = meet(dx, dy, wx, wy, wx * wx + wy * wy, reach2);
            if (at < t) [t, kind, a, b] = [at, 1, i, j];
          }
        }
      }
      for (const i of here) {
        x[i] += vx[i] * t;
        y[i] += vy[i] * t;
      }
      if (kind === 0) break;
      left -= t;

      if (kind === 1) {
        const dx = x[b] - x[a];
        const dy = y[b] - y[a];
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const nx = dx / d;
        const ny = dy / d;
        const along = (vx[b] - vx[a]) * nx + (vy[b] - vy[a]) * ny;
        // Two balls that only lean on each other don't bounce: a tight rack would never end.
        const j = (-(1 + (along < -8 ? BALL_BOUNCE : 0)) * along) / 2;
        vx[a] -= j * nx;
        vy[a] -= j * ny;
        vx[b] += j * nx;
        vy[b] += j * ny;
        if (a === 0 && first === null) first = b;
        if (along < -8) knocks.push({ ms: steps * STEP_MS, what: "ball", speed: -along });
      } else if (kind === 2) {
        railTouch(a, Math.abs(vy[a]));
        vy[a] = -vy[a] * RAIL_BOUNCE;
        vx[a] *= RAIL_SLIDE;
      } else if (kind === 3) {
        railTouch(a, Math.abs(vx[a]));
        vx[a] = -vx[a] * RAIL_BOUNCE;
        vy[a] *= RAIL_SLIDE;
      } else if (kind === 4) {
        const dx = x[a] - JAWS[b].x;
        const dy = y[a] - JAWS[b].y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const along = (vx[a] * dx + vy[a] * dy) / d;
        vx[a] -= ((1 + RAIL_BOUNCE) * along * dx) / d;
        vy[a] -= ((1 + RAIL_BOUNCE) * along * dy) / d;
        railTouch(a, -along);
      } else {
        knocks.push({ ms: steps * STEP_MS, what: "pocket", speed: Math.sqrt(vx[a] * vx[a] + vy[a] * vy[a]) });
        vx[a] = vy[a] = 0;
        pocketed.push(a);
        here.splice(here.indexOf(a), 1);
      }
    }

    let still = true;
    for (const i of here) {
      const v = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
      if (v === 0) continue;
      const slower = v - (DRAG + DRAG_V * v) * DT;
      const k = slower > 1 ? slower / v : 0;
      vx[i] *= k;
      vy[i] *= k;
      if (k > 0) still = false;
    }
    if (frame) {
      const now: Table = new Array(COUNT).fill(null);
      for (const i of here) now[i] = { x: x[i], y: y[i] };
      frame(now, steps * STEP_MS, knocks);
    }
    if (still) break;
  }

  const end: Table = new Array(COUNT).fill(null);
  for (const i of here) end[i] = { x: x[i], y: y[i] };
  return { table: settle(end), first, pocketed, rail, railed: railed.size, ms: Math.round(steps * STEP_MS) };
}

/** When something at (dx, dy), moving at (wx, wy), gets as close as sqrt(reach2) to the origin. Infinity = it does not. */
function meet(dx: number, dy: number, wx: number, wy: number, w2: number, reach2: number): number {
  const b = dx * wx + dy * wy;
  if (b >= -1e-7) return Infinity;
  const c = dx * dx + dy * dy - reach2;
  if (c <= 0) return 0;
  const disc = b * b - w2 * c;
  if (disc <= 0) return Infinity;
  return (-b - Math.sqrt(disc)) / w2;
}

/** Undoes what the rounding and a crowded rack may leave: nobody on top of anybody, nobody inside a rail. */
function settle(table: Table): Table {
  const out = table.map((p) => (p ? { ...p } : null));
  for (let round = 0; round < 6; round++) {
    for (let i = 0; i < COUNT; i++) {
      for (let j = i + 1; j < COUNT; j++) {
        const a = out[i];
        const b = out[j];
        if (!a || !b) continue;
        const d2 = dist2(a, b);
        if (d2 >= 4 * BALL_R * BALL_R || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const push = (2 * BALL_R + 0.02 - d) / 2 / d;
        const [px, py] = [(b.x - a.x) * push, (b.y - a.y) * push];
        a.x -= px;
        a.y -= py;
        b.x += px;
        b.y += py;
      }
    }
    for (const p of out) {
      if (!p) continue;
      if (onLongRail(p.x)) p.y = Math.max(BALL_R, Math.min(TABLE_H - BALL_R, p.y));
      if (onShortRail(p.y)) p.x = Math.max(BALL_R, Math.min(TABLE_W - BALL_R, p.x));
    }
  }
  return out.map((p) => p && { x: tidy(p.x), y: tidy(p.y) });
}

/** The triangle, with the 8 in the middle, one of each kind in the back corners and the rest as `rng` wants. */
export function rack(rng: () => number): Table {
  const shuffled = (list: number[]) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  const solids = shuffled([1, 2, 3, 4, 5, 6, 7]);
  const stripes = shuffled([9, 10, 11, 12, 13, 14, 15]);
  const corners = shuffled([solids.pop()!, stripes.pop()!]);
  const rest = shuffled([...solids, ...stripes]);
  const table: Table = new Array(COUNT).fill(null);
  table[0] = { ...HEAD_SPOT };
  const row = BALL_R * 1.7320508075688772 + 0.3;
  let n = 0;
  for (let r = 0; r < 5; r++) {
    for (let k = 0; k <= r; k++, n++) {
      const ball = n === 4 ? 8 : n === 10 ? corners[0] : n === 14 ? corners[1] : rest.pop()!;
      // A hair of space between them, never the same: no two breaks are alike.
      table[ball] = { x: tidy(FOOT_SPOT.x + r * row + rng() * 0.25), y: tidy(FOOT_SPOT.y + (k - r / 2) * (2 * BALL_R + 0.25) + (rng() - 0.5) * 0.2) };
    }
  }
  return table;
}

/** Can a ball rest here? `skip` = the ball being placed. */
export function isFree(table: Table, p: Point, skip = 0): boolean {
  if (p.x < BALL_R || p.x > TABLE_W - BALL_R || p.y < BALL_R || p.y > TABLE_H - BALL_R) return false;
  if (POCKETS.some((k) => dist2(k, p) <= (k.r + 1) * (k.r + 1))) return false;
  return table.every((b, i) => !b || i === skip || dist2(b, p) >= 4 * BALL_R * BALL_R);
}

/** The free spot closest to `spot`, going along the table first towards the rack and then back. */
export function freeSpot(table: Table, spot: Point, ball: number): Point {
  for (let d = 0; d < TABLE_W; d += 2) {
    for (const x of [spot.x + d, spot.x - d]) if (isFree(table, { x, y: spot.y }, ball)) return { x, y: spot.y };
  }
  return { ...spot };
}

/** A shot as it can be played: never stronger than MAX_SPEED. null = there is no shot there. */
export function tidyShot(vx: unknown, vy: unknown): Shot | null {
  if (typeof vx !== "number" || typeof vy !== "number" || !Number.isFinite(vx) || !Number.isFinite(vy)) return null;
  const v = Math.sqrt(vx * vx + vy * vy);
  if (!(v >= MIN_SPEED) || !Number.isFinite(v)) return null;
  const k = v > MAX_SPEED ? MAX_SPEED / v : 1;
  return { vx: tidy(vx * k), vy: tidy(vy * k) };
}

export const tidyPoint = (p: unknown): Point | null => {
  const { x, y } = (p ?? {}) as Partial<Point>;
  return typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y) ? { x: tidy(x), y: tidy(y) } : null;
};
