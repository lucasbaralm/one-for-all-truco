// The robot of Sinuca. It thinks like a person at the table: which of my balls has a clear way to a pocket, where the cue
// ball must touch it, and what is left after the shot. The best ideas are tried on the real physics, and the hand
// shakes more or less depending on the level.

import type { BotLevel } from "@/lib/roomkit/seats";
import { SinucaState, ballsOf, canPlace, groupOfSide, judge, otherSide, targetsOf } from "./engine";
import { BALL_R, HEAD_SPOT, MAX_SPEED, POCKETS, Point, RAIL_BOUNCE, RAIL_SLIDE, Shot, TABLE_H, TABLE_W, Table, playShot } from "./physics";

interface Skill {
  /** Typical error of the angle, in radians, and of the force (a fraction). */
  shake: number;
  force: number;
  /** How many shots it imagines before choosing. */
  ideas: number;
  /** Does it care about what the next shot will look like? */
  plans: boolean;
  breakPower: number;
}
const SKILL: Record<BotLevel, Skill> = {
  easy: { shake: 0.034, force: 0.16, ideas: 5, plans: false, breakPower: 0.7 },
  medium: { shake: 0.013, force: 0.08, ideas: 14, plans: false, breakPower: 0.92 },
  hard: { shake: 0.0055, force: 0.03, ideas: 30, plans: true, breakPower: 1 },
};

export interface BotShot extends Shot {
  cue?: Point;
}
interface Idea extends BotShot {
  /** 0 to 1: how much room for error the shot has. */
  chance: number;
}

const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const len = (v: Point) => Math.sqrt(v.x * v.x + v.y * v.y);
const unit = (v: Point): Point => {
  const d = len(v) || 1;
  return { x: v.x / d, y: v.y / d };
};

/** Does a ball going straight from `a` to `b` touch nobody but the ones in `skip`? */
export function clearWay(table: Table, a: Point, b: Point, skip: readonly number[]): boolean {
  const way = sub(b, a);
  const d = len(way);
  if (d === 0) return true;
  const u = unit(way);
  return table.every((p, i) => {
    if (!p || skip.includes(i)) return true;
    const to = sub(p, a);
    const along = Math.max(0, Math.min(d, to.x * u.x + to.y * u.y));
    const off = sub(to, { x: u.x * along, y: u.y * along });
    return len(off) > 2 * BALL_R - 0.5;
  });
}

/** Speed to go `d` far and still arrive with `arrive`. */
const speedFor = (d: number, arrive: number) => Math.sqrt(arrive * arrive + 160 * d) + 0.4 * d;

/** Shots at one ball into one pocket, from where the cue ball is. */
function potIdeas(table: Table, cue: Point, ball: number, cuePlace?: Point): Idea[] {
  const target = table[ball]!;
  const out: Idea[] = [];
  for (const [k, pocket] of POCKETS.entries()) {
    const way = sub(pocket, target);
    const u = unit(way);
    // The middle pockets are only open from the front.
    if (k % 3 === 1 && Math.abs(u.y) < 0.55) continue;
    const ghost = { x: target.x - u.x * 2 * BALL_R, y: target.y - u.y * 2 * BALL_R };
    if (ghost.x < BALL_R || ghost.x > TABLE_W - BALL_R || ghost.y < BALL_R || ghost.y > TABLE_H - BALL_R) continue;
    const aim = sub(ghost, cue);
    const go = unit(aim);
    const cut = go.x * u.x + go.y * u.y;
    if (cut < 0.22 || !clearWay(table, cue, ghost, [0, ball]) || !clearWay(table, target, pocket, [0, ball])) continue;
    const [d1, d2] = [len(aim) + 1, len(way)];
    const chance = Math.min(1, (cut * 9000) / (d1 * d2));
    for (const arrive of [170, 520]) {
      const v = Math.min(MAX_SPEED, speedFor(d1, speedFor(d2, arrive) / cut));
      out.push({ vx: go.x * v, vy: go.y * v, cue: cuePlace, chance: arrive === 170 ? chance : chance * 0.97 });
    }
  }
  return out;
}

/** The easiest shot there is for these balls, 0 (none) to 1. */
const bestChance = (table: Table, balls: readonly number[]) => (table[0] ? Math.max(0, ...balls.flatMap((b) => potIdeas(table, table[0]!, b).map((i) => i.chance))) : 0);

/** With the cue ball in hand: right behind each ball, looking at each pocket. */
function handIdeas(state: SinucaState, targets: readonly number[]): Idea[] {
  const out: Idea[] = [];
  for (const ball of targets) {
    const target = state.table[ball]!;
    for (const pocket of POCKETS) {
      const u = unit(sub(pocket, target));
      for (const [back, aside] of [[110, 0], [190, 0], [150, 45], [150, -45]]) {
        const cue = { x: Math.round(target.x - u.x * back - u.y * aside), y: Math.round(target.y - u.y * back + u.x * aside) };
        if (!canPlace(state, cue)) continue;
        out.push(...potIdeas(state.table.map((p, i) => (i === 0 ? cue : p)), cue, ball, cue));
      }
    }
  }
  return out;
}

/** Nothing to pocket: at least touch the right ball, straight or off a rail. */
function safeIdeas(table: Table, targets: readonly number[], rng: () => number): Idea[] {
  const cue = table[0]!;
  const out: Idea[] = [];
  const add = (to: Point, d: number, k: number) => {
    const u = unit(sub(to, cue));
    const v = Math.min(MAX_SPEED, speedFor(d, 260) * k);
    out.push({ vx: u.x * v, vy: u.y * v, chance: 0 });
  };
  for (const b of targets) {
    const p = table[b]!;
    const u = unit(sub(p, cue));
    const d = len(sub(p, cue));
    for (const side of [0, 18, -18]) {
      const to = { x: p.x - u.y * side, y: p.y + u.x * side };
      if (clearWay(table, cue, to, [0, b])) add(to, d + 250, 1);
    }
    // One rail: aim at the ball's reflection, a little further away because the rail takes more speed than it returns.
    const off = RAIL_SLIDE / RAIL_BOUNCE;
    const [low, right] = [TABLE_H - BALL_R, TABLE_W - BALL_R];
    for (const m of [{ x: p.x, y: BALL_R - (p.y - BALL_R) * off }, { x: p.x, y: low + (low - p.y) * off }, { x: BALL_R - (p.x - BALL_R) * off, y: p.y }, { x: right + (right - p.x) * off, y: p.y }]) add(m, len(sub(m, cue)) + 200, 1.25);
  }
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** What the table is worth to the shooter after this shot. */
function worth(state: SinucaState, idea: Idea, plans: boolean): number {
  const seat = state.players[state.turn];
  const mine = groupOfSide(state, seat.side);
  const from = idea.cue ? state.table.map((p, i) => (i === 0 ? idea.cue! : p)) : state.table;
  const r = playShot(from, idea);
  const v = judge(r, { broken: state.broken, mine, left: mine ? ballsOf(state.table, mine).length : 7 });
  if (v.over) return v.over.won ? 1000 : -1000;
  if (v.foul) return v.foul === "scratch" ? -260 : -200;
  if (!plans) return v.keep ? 100 + idea.chance * 60 : 0;
  const group = v.group ? (seat.side === 0 ? v.group : v.group === "solids" ? "stripes" : "solids") : state.group;
  const after = { ...state, table: r.table, broken: true, group };
  const next = bestChance(r.table, targetsOf(after, v.keep ? seat.side : otherSide(seat.side)));
  return v.keep ? 100 + idea.chance * 70 + next * 55 : -next * 80;
}

/** About -1 to 1, mostly near 0. */
const wobble = (rng: () => number) => (rng() + rng() + rng()) / 1.5 - 1;

export function chooseShot(state: SinucaState, level: BotLevel, rng: () => number): BotShot {
  const skill = SKILL[level];
  const seat = state.players[state.turn];
  const table = state.table;
  const cue = table[0]!;
  let best: Idea;
  if (!state.broken) {
    // The break: from a little to the side of the spot, at the first ball of the triangle.
    const place = state.hand ? { x: HEAD_SPOT.x, y: Math.round(HEAD_SPOT.y + (rng() - 0.5) * 120) } : cue;
    const apex = table.reduce<Point>((a, p, i) => (p && i > 0 && p.x < a.x ? p : a), { x: Infinity, y: 0 });
    const u = unit(sub(apex, place));
    const v = MAX_SPEED * skill.breakPower;
    best = { vx: u.x * v, vy: u.y * v, chance: 1, cue: state.hand ? place : undefined };
  } else {
    const targets = targetsOf(state, seat.side);
    const pots = (state.hand ? handIdeas(state, targets) : targets.flatMap((b) => potIdeas(table, cue, b))).sort((a, b) => b.chance - a.chance).slice(0, skill.ideas);
    let top = -Infinity;
    best = { vx: 400, vy: 0, chance: 0 };
    const consider = (ideas: Idea[], enough: number) => {
      for (const idea of ideas) {
        if (top >= enough) return;
        const w = worth(state, idea, skill.plans);
        if (w > top) [top, best] = [w, idea];
      }
    };
    consider(pots, 1000);
    if (top <= 0) consider(safeIdeas(table, targets, rng).slice(0, skill.ideas + 8), skill.plans ? 1000 : 0);
  }
  const turn = wobble(rng) * skill.shake * 1.6;
  const k = Math.min(1 + wobble(rng) * skill.force, MAX_SPEED / len({ x: best.vx, y: best.vy }));
  return { vx: (best.vx - best.vy * turn) * k, vy: (best.vy + best.vx * turn) * k, ...(best.cue ? { cue: best.cue } : {}) };
}
