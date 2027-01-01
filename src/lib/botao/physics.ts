// Physics of Futebol de Botão: round buttons and a ball sliding on a table. Pure and repeatable: the room server decides
// the result of a flick and every screen replays the SAME flick with this very code, so only the flick travels, not the
// frames. That is why it only uses + - * / and sqrt, which give the same bits in every browser (sin and cos may not).
//
// Units: the pitch is 1000 x 640, speeds are units per second. The home side defends x = 0, the away side x = 1000.

export const PITCH_W = 1000;
export const PITCH_H = 640;
export const GOAL_TOP = 215;
export const GOAL_BOTTOM = 425;
/** Field buttons of each side (the keeper is apart: nobody flicks it). */
export const PER_SIDE = 5;
export const BUTTON_R = 27;
export const BALL_R = 12;
export const KEEPER_R = 30;
export const MAX_SPEED = 1500;
export const MIN_SPEED = 60;

export interface Point {
  x: number;
  y: number;
}
export interface Table {
  /** 0 to 4 = home, 5 to 9 = away. */
  buttons: Point[];
  ball: Point;
}
export interface Flick {
  button: number;
  vx: number;
  vy: number;
}
export type SideId = "home" | "away";
export const sideOfButton = (button: number): SideId => (button < PER_SIDE ? "home" : "away");
export const rivalOf = (side: SideId): SideId => (side === "home" ? "away" : "home");

const STEP = 1 / 120;
const MAX_STEPS = 120 * 9;
const BUTTON_DRAG = 900;
const BALL_DRAG = 430;
const BUTTON_MASS = 3;
const WALL_BOUNCE = 0.72;
const HIT_BOUNCE = 0.86;
const POST_R = 5;
const POSTS: readonly Point[] = [
  { x: 0, y: GOAL_TOP },
  { x: 0, y: GOAL_BOTTOM },
  { x: PITCH_W, y: GOAL_TOP },
  { x: PITCH_W, y: GOAL_BOTTOM },
];

/** The keepers follow the ball a little by themselves: always on the line, never covering the whole goal. */
export function keepers(ball: Point): Record<SideId, Point> {
  const y = PITCH_H / 2 + Math.max(-62, Math.min(62, (ball.y - PITCH_H / 2) * 0.4));
  return { home: { x: 34, y }, away: { x: PITCH_W - 34, y } };
}

/** Kick-off: `first` has a button ready to touch the ball. */
export function kickOff(first: SideId): Table {
  const home: Point[] = [
    { x: 170, y: 190 },
    { x: 170, y: 450 },
    { x: 300, y: 320 },
    { x: 400, y: 150 },
    { x: 400, y: 490 },
  ];
  const away = home.map(({ x, y }) => ({ x: PITCH_W - x, y }));
  if (first === "home") home[2] = { x: 430, y: 320 };
  else away[2] = { x: PITCH_W - 430, y: 320 };
  return { buttons: [...home, ...away], ball: { x: PITCH_W / 2, y: PITCH_H / 2 } };
}

interface Body extends Point {
  vx: number;
  vy: number;
  r: number;
  /** 0 = never moves. */
  inv: number;
}

export interface FlickResult {
  table: Table;
  /** Who scored; null = no goal. */
  goal: SideId | null;
  /** What the flicked button touched first. */
  first: "ball" | "rival" | null;
  ms: number;
}

/** Pushes two bodies apart and makes them bounce. Returns how fast they met; -1 = they did not touch. */
function collide(a: Body, b: Body): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const reach = a.r + b.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= reach * reach || a.inv + b.inv === 0) return -1;
  const d = Math.sqrt(d2) || 0.001;
  const nx = d2 === 0 ? 1 : dx / d;
  const ny = d2 === 0 ? 0 : dy / d;
  const push = (reach - d) / (a.inv + b.inv);
  a.x -= nx * push * a.inv;
  a.y -= ny * push * a.inv;
  b.x += nx * push * b.inv;
  b.y += ny * push * b.inv;
  const along = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (along < 0) {
    const j = (-(1 + HIT_BOUNCE) * along) / (a.inv + b.inv);
    a.vx -= j * nx * a.inv;
    a.vy -= j * ny * a.inv;
    b.vx += j * nx * b.inv;
    b.vy += j * ny * b.inv;
  }
  return along < 0 ? -along : 0;
}

const inMouth = (y: number) => y > GOAL_TOP && y < GOAL_BOTTOM;

function walls(b: Body, isBall: boolean) {
  if (b.y < b.r) {
    b.y = b.r;
    if (b.vy < 0) b.vy = -b.vy * WALL_BOUNCE;
  } else if (b.y > PITCH_H - b.r) {
    b.y = PITCH_H - b.r;
    if (b.vy > 0) b.vy = -b.vy * WALL_BOUNCE;
  }
  // Only the ball fits in the goal.
  if (isBall && inMouth(b.y)) return;
  if (b.x < b.r) {
    b.x = b.r;
    if (b.vx < 0) b.vx = -b.vx * WALL_BOUNCE;
  } else if (b.x > PITCH_W - b.r) {
    b.x = PITCH_W - b.r;
    if (b.vx > 0) b.vx = -b.vx * WALL_BOUNCE;
  }
}

function slow(b: Body, drag: number) {
  const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  const left = v - drag * STEP;
  const k = left > 0 ? left / v : 0;
  b.vx *= k;
  b.vy *= k;
}

const tidy = (n: number) => Math.round(n * 100) / 100;

/** The ball never rests against the border: a button needs room to get behind it. */
export const BALL_MARGIN = 44;

/**
 * Where everything ends up once it stopped: the ball a little inside the pitch, and nothing under a keeper, who has just
 * moved to follow the ball. The ball only slides along x next to a keeper, so the keepers don't move again.
 */
export function settle(table: Table): Table {
  const between = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
  const ball = { x: between(table.ball.x, BALL_MARGIN, PITCH_W - BALL_MARGIN), y: between(table.ball.y, BALL_MARGIN, PITCH_H - BALL_MARGIN) };
  const guard = keepers(ball);
  const reach = KEEPER_R + BALL_R + 1;
  const dy = ball.y - guard.home.y;
  if (dy * dy < reach * reach) {
    const front = Math.sqrt(reach * reach - dy * dy);
    ball.x = between(ball.x, guard.home.x + front, guard.away.x - front);
  }
  const buttons = table.buttons.map((b) => ({ ...b }));
  /** Moves the button `b` out of a circle that stays where it is. */
  const leave = (b: Point, from: Point, r: number) => {
    const dx = b.x - from.x;
    const dyy = b.y - from.y;
    const d = Math.sqrt(dx * dx + dyy * dyy);
    if (d >= r) return;
    const k = d > 0 ? r / d : 0;
    b.x = d > 0 ? from.x + dx * k : from.x + r;
    b.y = d > 0 ? from.y + dyy * k : from.y;
  };
  for (let round = 0; round < 12; round++) {
    for (const [i, b] of buttons.entries()) {
      leave(b, ball, BUTTON_R + BALL_R + 0.5);
      for (const [j, o] of buttons.entries()) if (j !== i) leave(b, o, BUTTON_R * 2 + 0.1);
      leave(b, guard.home, BUTTON_R + KEEPER_R + 0.5);
      leave(b, guard.away, BUTTON_R + KEEPER_R + 0.5);
      b.x = between(b.x, BUTTON_R, PITCH_W - BUTTON_R);
      b.y = between(b.y, BUTTON_R, PITCH_H - BUTTON_R);
    }
  }
  return { buttons: buttons.map((b) => ({ x: tidy(b.x), y: tidy(b.y) })), ball: { x: tidy(ball.x), y: tidy(ball.y) } };
}

/**
 * Plays the whole flick. `frame` (only the screens use it) gets every step: the positions, the time in ms and how hard the
 * hardest knock of that step was (0 = none).
 */
export function playFlick(table: Table, flick: Flick, frame?: (table: Table, ms: number, knock: number) => void): FlickResult {
  const guard = keepers(table.ball);
  const still = (p: Point, r: number, inv: number): Body => ({ x: p.x, y: p.y, vx: 0, vy: 0, r, inv });
  const buttons = table.buttons.map((p) => still(p, BUTTON_R, 1 / BUTTON_MASS));
  const ball = still(table.ball, BALL_R, 1);
  const fixed = [still(guard.home, KEEPER_R, 0), still(guard.away, KEEPER_R, 0)];
  const posts = POSTS.map((p) => still(p, POST_R, 0));
  buttons[flick.button].vx = flick.vx;
  buttons[flick.button].vy = flick.vy;
  const mine = sideOfButton(flick.button);
  let first: FlickResult["first"] = null;
  let goal: SideId | null = null;
  let steps = 0;

  while (steps < MAX_STEPS && !goal) {
    steps++;
    let knock = 0;
    const hit = (a: Body, b: Body) => {
      const speed = collide(a, b);
      if (speed > knock) knock = speed;
      return speed >= 0;
    };
    for (const b of buttons) {
      b.x += b.vx * STEP;
      b.y += b.vy * STEP;
      slow(b, BUTTON_DRAG);
    }
    ball.x += ball.vx * STEP;
    ball.y += ball.vy * STEP;
    slow(ball, BALL_DRAG);

    for (let i = 0; i < buttons.length; i++) {
      for (let j = i + 1; j < buttons.length; j++) {
        if (hit(buttons[i], buttons[j]) && !first && (i === flick.button || j === flick.button)) {
          if (sideOfButton(i === flick.button ? j : i) !== mine) first = "rival";
        }
      }
      if (hit(buttons[i], ball) && !first && i === flick.button) first = "ball";
      for (const k of fixed) hit(k, buttons[i]);
      walls(buttons[i], false);
    }
    for (const k of fixed) hit(k, ball);
    for (const p of posts) hit(p, ball);
    walls(ball, true);
    if (ball.x < -BALL_R) goal = "away";
    else if (ball.x > PITCH_W + BALL_R) goal = "home";

    frame?.({ buttons: buttons.map(({ x, y }) => ({ x, y })), ball: { x: ball.x, y: ball.y } }, steps * STEP * 1000, knock);
    if (ball.vx === 0 && ball.vy === 0 && buttons.every((b) => b.vx === 0 && b.vy === 0)) break;
  }

  const end: Table = { buttons: buttons.map((b) => ({ x: tidy(b.x), y: tidy(b.y) })), ball: { x: tidy(ball.x), y: tidy(ball.y) } };
  // A ball that stopped on the line comes back to the pitch: it was not a goal.
  return { table: goal ? end : settle(end), goal, first, ms: Math.round(steps * STEP * 1000) };
}

/** A flick as it can be played: whole numbers and never stronger than MAX_SPEED. null = nothing there. */
export function tidyFlick(button: unknown, vx: unknown, vy: unknown): Flick | null {
  if (typeof button !== "number" || !Number.isInteger(button) || button < 0 || button >= PER_SIDE * 2) return null;
  if (typeof vx !== "number" || typeof vy !== "number" || !Number.isFinite(vx) || !Number.isFinite(vy)) return null;
  const v = Math.sqrt(vx * vx + vy * vy);
  if (v < MIN_SPEED) return null;
  const k = v > MAX_SPEED ? MAX_SPEED / v : 1;
  return { button, vx: Math.round(vx * k), vy: Math.round(vy * k) };
}
