// A putt as a film: where the ball is at any instant, and what it hit on the way. The screens work it out once and then only
// look it up.

import { type Hole, type Knock, type Point, type PuttEnd, STEP_MS, playPutt } from "./physics";

export interface Film {
  xs: number[];
  ys: number[];
  ms: number;
  end: Point;
  how: PuttEnd;
  knocks: { ms: number; kind: NonNullable<Knock> }[];
}

export function filmOf(hole: Hole, putt: { from: Point; vx: number; vy: number; at: number }): Film {
  const xs = [putt.from.x];
  const ys = [putt.from.y];
  const knocks: Film["knocks"] = [];
  const r = playPutt(hole, putt.from, putt.vx, putt.vy, putt.at, (x, y, ms, knock) => {
    xs.push(x);
    ys.push(y);
    if (knock) knocks.push({ ms, kind: knock });
  });
  return { xs, ys, knocks, ...r };
}

/** Where the ball is `t` ms after the putt. */
export function spotAt(film: Film, t: number): Point {
  const last = film.xs.length - 1;
  const step = Math.max(0, t) / STEP_MS;
  const i = Math.floor(step);
  if (i >= last) return film.end;
  const k = step - i;
  return { x: film.xs[i] + (film.xs[i + 1] - film.xs[i]) * k, y: film.ys[i] + (film.ys[i + 1] - film.ys[i]) * k };
}
