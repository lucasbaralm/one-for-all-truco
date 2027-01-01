// From the finger to the flick: how the pitch is turned for whoever looks at it, and how pulling a button back becomes a
// speed. Pure, so all four ways of looking (each side, lying down or standing up) can be tested.

import { BALL_R, BUTTON_R, KEEPER_R, MAX_SPEED, MIN_SPEED, PER_SIDE, PITCH_H, PITCH_W, Point, SideId, Table, keepers } from "./physics";

/** How the pitch is drawn: `side` attacks to the right (lying down) or up (standing, on phones). */
export interface Look {
  side: SideId;
  standing: boolean;
}

/** The picture is a little bigger than the pitch: the goals and the wooden border. */
export const EDGE = { goal: 78, side: 46 };
export const sizeOf = ({ standing }: Look) => {
  const long = PITCH_W + EDGE.goal * 2;
  const short = PITCH_H + EDGE.side * 2;
  return standing ? { w: short, h: long } : { w: long, h: short };
};

/** Direction on the pitch → direction on the picture. */
export function turn(v: Point, { side, standing }: Look): Point {
  // The away side sees everything turned half way round.
  const x = side === "home" ? v.x : -v.x;
  const y = side === "home" ? v.y : -v.y;
  return standing ? { x: y, y: -x } : { x, y };
}

export function unturn(v: Point, { side, standing }: Look): Point {
  const x = standing ? -v.y : v.x;
  const y = standing ? v.x : v.y;
  return side === "home" ? { x, y } : { x: -x, y: -y };
}

const CENTER = { x: PITCH_W / 2, y: PITCH_H / 2 };

/** Point of the pitch → point of the picture. */
export function toPicture(p: Point, look: Look): Point {
  const v = turn({ x: p.x - CENTER.x, y: p.y - CENTER.y }, look);
  const { w, h } = sizeOf(look);
  return { x: v.x + w / 2, y: v.y + h / 2 };
}

export function toPitch(p: Point, look: Look): Point {
  const { w, h } = sizeOf(look);
  const v = unturn({ x: p.x - w / 2, y: p.y - h / 2 }, look);
  return { x: v.x + CENTER.x, y: v.y + CENTER.y };
}

/** Pulling less than this cancels; more than PULL_MAX doesn't add force. In units of the pitch. */
export const PULL_MIN = 24;
export const PULL_MAX = 190;

/**
 * How far the finger can go before the edge of the screen (`w` x `h`), from `start` in the direction of `now`. On a phone a
 * button near the border has less room behind it than PULL_MAX: there the full power comes sooner. All in pixels.
 */
export function roomToEdge(start: Point, now: Point, w: number, h: number): number {
  const dx = now.x - start.x;
  const dy = now.y - start.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d === 0) return Infinity;
  const along = (v: number, at: number, size: number) => (v > 0 ? ((size - at) * d) / v : v < 0 ? (at * d) / -v : Infinity);
  return Math.min(along(dx, start.x, w), along(dy, start.y, h));
}

/** The pull that gives full power, given the room there is (in units of the pitch). */
export const fullPull = (room: number) => Math.max(PULL_MIN * 2, Math.min(PULL_MAX, room));

/** 0 = nothing happens, up to 1 = the strongest flick. */
export function powerOf(pull: Point, full = PULL_MAX): number {
  const d = Math.sqrt(pull.x * pull.x + pull.y * pull.y);
  return Math.max(0, Math.min(1, (d - PULL_MIN) / (full - PULL_MIN)));
}

/** `pull` = how far the finger went back, on the pitch. null = let go too close: no flick. */
export function flickFrom(pull: Point, full = PULL_MAX): { vx: number; vy: number } | null {
  const power = powerOf(pull, full);
  if (power === 0) return null;
  const d = Math.sqrt(pull.x * pull.x + pull.y * pull.y);
  const speed = MIN_SPEED * 2 + (MAX_SPEED - MIN_SPEED * 2) * power;
  return { vx: (-pull.x / d) * speed, vy: (-pull.y / d) * speed };
}

/** My button closest to `p`, if it is close enough to be the one the finger wants. */
export function grab(table: Table, side: SideId, p: Point, reach = BUTTON_R * 1.9): number | null {
  let best: { i: number; d: number } | null = null;
  for (let n = 0; n < PER_SIDE; n++) {
    const i = side === "home" ? n : n + PER_SIDE;
    const b = table.buttons[i];
    const d = Math.sqrt((b.x - p.x) ** 2 + (b.y - p.y) ** 2);
    if (d <= reach && (!best || d < best.d)) best = { i, d };
  }
  return best?.i ?? null;
}

/** How far a button slides by itself with this speed (must match BUTTON_DRAG in physics.ts, which a test checks). */
export const reachOf = (speed: number) => (speed * speed) / 1800;

export type Hit = "ball" | "rival" | "mate" | "keeper";

/** Where the center of the flicked button goes in a straight line: until it stops or touches the first thing. */
export function aimLine(table: Table, button: number, v: { vx: number; vy: number }): { to: Point; hits: Hit | null } {
  const from = table.buttons[button];
  const speed = Math.sqrt(v.vx * v.vx + v.vy * v.vy) || 1;
  const dir = { x: v.vx / speed, y: v.vy / speed };
  let far = reachOf(speed);
  let hits: Hit | null = null;
  // The border: the line stops there (it does bounce, but that is for the eye to guess).
  if (dir.x > 0) far = Math.min(far, (PITCH_W - BUTTON_R - from.x) / dir.x);
  if (dir.x < 0) far = Math.min(far, (BUTTON_R - from.x) / dir.x);
  if (dir.y > 0) far = Math.min(far, (PITCH_H - BUTTON_R - from.y) / dir.y);
  if (dir.y < 0) far = Math.min(far, (BUTTON_R - from.y) / dir.y);
  const guard = keepers(table.ball);
  const things: { p: Point; r: number; what: Hit }[] = [
    { p: table.ball, r: BALL_R, what: "ball" },
    { p: guard.home, r: KEEPER_R, what: "keeper" },
    { p: guard.away, r: KEEPER_R, what: "keeper" },
    ...table.buttons.flatMap((p, i) => (i === button ? [] : [{ p, r: BUTTON_R, what: i < PER_SIDE === button < PER_SIDE ? "mate" : "rival" } satisfies { p: Point; r: number; what: Hit }])),
  ];
  for (const { p, r, what } of things) {
    const dx = p.x - from.x;
    const dy = p.y - from.y;
    const along = dx * dir.x + dy * dir.y;
    const reach = r + BUTTON_R;
    const gap = reach * reach - (dx * dx + dy * dy - along * along);
    if (along <= 0 || gap <= 0) continue;
    const d = Math.max(0, along - Math.sqrt(gap));
    if (d < far) {
      far = d;
      hits = what;
    }
  }
  return { to: { x: from.x + dir.x * Math.max(0, far), y: from.y + dir.y * Math.max(0, far) }, hits };
}
