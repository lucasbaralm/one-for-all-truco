// The film of a flick: every step of the physics, played again on each screen from the same start (see physics.ts), and
// what to draw at any moment of it: the flick itself, the party of a goal and everything sliding to where it stays.

import { TIMING } from "./engine";
import type { Replay } from "./engine";
import { PITCH_W, Point, SideId, Table, keepers, playFlick } from "./physics";

export interface Scene extends Table {
  keepers: Record<SideId, Point>;
}

export interface Film {
  frames: Table[];
  /** Times of the knocks (ms) and how hard they were, for the sounds. */
  knocks: { ms: number; speed: number }[];
  ms: number;
  goal: SideId | null;
  guard: Record<SideId, Point>;
}

/** How long things take to slide to their final places, at the very end. */
export const SLIDE_MS = 320;
const STEPS_PER_MS = 120 / 1000;

export function shoot(replay: Pick<Replay, "from" | "flick">): Film {
  const frames: Table[] = [replay.from];
  const knocks: Film["knocks"] = [];
  const r = playFlick(replay.from, replay.flick, (table, ms, knock) => {
    frames.push(table);
    if (knock > 40) knocks.push({ ms, speed: knock });
  });
  return { frames, knocks, ms: r.ms, goal: r.goal, guard: keepers(replay.from.ball) };
}

/** From the start of the flick until the table is ready for the next one: the same time the server waits. */
export const lengthOf = (film: Film) => film.ms + (film.goal ? TIMING.GOAL_MS : TIMING.REST_MS);

const mix = (a: Point, b: Point, k: number): Point => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
const mixTables = (a: Table, b: Table, k: number): Table => ({ buttons: a.buttons.map((p, i) => mix(p, b.buttons[i], k)), ball: mix(a.ball, b.ball, k) });

/** The flick ends the moment the ball crosses the line: from there it rolls on into the net. */
const NET = 34;
const NET_MS = 240;
const netted = (ball: Point): Point => (ball.x < 0 ? { x: -NET, y: ball.y } : ball.x > PITCH_W ? { x: PITCH_W + NET, y: ball.y } : ball);

/** Nothing moving. */
export const still = (table: Table): Scene => ({ ...table, ball: netted(table.ball), keepers: keepers(table.ball) });

/** What the table looks like `t` ms into the film; `final` = the table the server says it ended with. */
export function sceneAt(film: Film, final: Table, t: number): Scene {
  if (t >= lengthOf(film)) return still(final);
  const last = film.frames.length - 1;
  if (t < film.ms) {
    const at = Math.max(0, t) * STEPS_PER_MS;
    const i = Math.min(last, Math.floor(at));
    return { ...mixTables(film.frames[i], film.frames[Math.min(last, i + 1)], at - i), keepers: film.guard };
  }
  const k = Math.max(0, Math.min(1, 1 - (lengthOf(film) - t) / SLIDE_MS));
  const soft = k * k * (3 - 2 * k);
  const rest = keepers(final.ball);
  const end = film.frames[last];
  const ball = film.goal ? mix(end.ball, netted(end.ball), Math.min(1, (t - film.ms) / NET_MS)) : end.ball;
  return { ...mixTables({ ...end, ball }, still(final), soft), keepers: { home: mix(film.guard.home, rest.home, soft), away: mix(film.guard.away, rest.away, soft) } };
}
