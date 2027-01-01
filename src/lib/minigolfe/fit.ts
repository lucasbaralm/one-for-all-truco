// How a hole goes on the screen: the largest size that fits, lying down or turned 90 degrees (the tee at the bottom and the
// cup at the top, on a phone held upright), and the way back from a finger on the screen to the hole.

import { MAX_SPEED, MIN_SPEED, type Point } from "./physics";

export interface Fit {
  turned: boolean;
  /** Pixels per unit. */
  scale: number;
  /** Size on the screen, in pixels. */
  width: number;
  height: number;
  /** Size of the hole, in units. */
  w: number;
  h: number;
}

export function fitHole(w: number, h: number, boxW: number, boxH: number): Fit {
  const flat = Math.min(boxW / w, boxH / h);
  const upright = Math.min(boxW / h, boxH / w);
  const turned = upright > flat * 1.02;
  const scale = Math.max(0, turned ? upright : flat);
  return { turned, scale, width: (turned ? h : w) * scale, height: (turned ? w : h) * scale, w, h };
}

/** From the hole to pixels inside the drawing. */
export const toScreen = (f: Fit, p: Point): Point => (f.turned ? { x: p.y * f.scale, y: (f.w - p.x) * f.scale } : { x: p.x * f.scale, y: p.y * f.scale });
/** From pixels inside the drawing to the hole. */
export const toHole = (f: Fit, p: Point): Point => (f.turned ? { x: f.w - p.y / f.scale, y: p.x / f.scale } : { x: p.x / f.scale, y: p.y / f.scale });
/** The SVG transform that does the same as toScreen, in units. */
export const holeTransform = (f: Pick<Fit, "turned" | "w">) => (f.turned ? `matrix(0 -1 1 0 0 ${f.w})` : undefined);

/** How far to pull for a full putt, in pixels: comfortable with a finger, never longer than the screen allows. */
export const pullFor = (f: Fit) => Math.max(90, Math.min(210, Math.min(f.width, f.height) * 0.55));
/** A pull shorter than this is a change of mind. */
export const MIN_PULL = 12;

export interface Aim {
  /** 0 to 1. */
  power: number;
  vx: number;
  vy: number;
}

/** The slingshot: the ball goes the opposite way of the pull (`dx`, `dy` in pixels). null = cancelled. */
export function aimFrom(f: Fit, dx: number, dy: number): Aim | null {
  const pull = Math.hypot(dx, dy);
  if (pull < MIN_PULL) return null;
  const power = Math.min(1, (pull - MIN_PULL) / (pullFor(f) - MIN_PULL));
  // Softer at the start of the pull: the short putts are the ones that need care.
  const speed = MIN_SPEED + 15 + (MAX_SPEED - MIN_SPEED - 15) * Math.pow(power, 1.25);
  const ux = -dx / pull;
  const uy = -dy / pull;
  const dir = f.turned ? { x: -uy, y: ux } : { x: ux, y: uy };
  return { power, vx: dir.x * speed, vy: dir.y * speed };
}
