// The Futebol de Botão bot: thinks of a few flicks (straight at the ball, aimed so that it leaves towards the goal, or
// off a wall), plays each one with the real physics and keeps the best. The level is how many it tries and how much its
// hand shakes.

import type { BotLevel } from "@/lib/roomkit/seats";
import { BALL_R, BUTTON_R, Flick, GOAL_BOTTOM, GOAL_TOP, MAX_SPEED, PER_SIDE, PITCH_H, PITCH_W, Point, SideId, Table, playFlick, rivalOf, sideOfButton, tidyFlick } from "./physics";

const LEVEL: Record<BotLevel, { tries: number; shake: number }> = {
  easy: { tries: 5, shake: 0.16 },
  medium: { tries: 16, shake: 0.06 },
  hard: { tries: 44, shake: 0.018 },
};

const dist = (a: Point, b: Point) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);

/** Speed vector from `from` through `to`. */
function towards(from: Point, to: Point, speed: number): { vx: number; vy: number } {
  const d = dist(from, to) || 1;
  return { vx: ((to.x - from.x) / d) * speed, vy: ((to.y - from.y) / d) * speed };
}

/** How good the table is for `side` after a flick. */
function judge(before: Table, shot: Flick, side: SideId, touches: number): number {
  const r = playFlick(before, shot);
  if (r.goal) return r.goal === side ? 10_000 : -10_000;
  const goalX = side === "home" ? PITCH_W : 0;
  const ball = r.table.ball;
  let score = -Math.abs(goalX - ball.x) - Math.abs(ball.y - PITCH_H / 2) * 0.4;
  if (r.first === "rival") score -= 500;
  else if (r.first === null) score -= 350;
  else if (touches + 1 < 3) score += 220;
  // The rival right behind the ball, facing my goal, is bad news.
  const theirs = r.table.buttons.filter((_, i) => sideOfButton(i) === rivalOf(side));
  score += Math.min(...theirs.map((b) => dist(b, ball))) * 0.35;
  return score;
}

export function chooseFlick(table: Table, side: SideId, touches: number, level: BotLevel, rng: () => number): Flick {
  const { tries, shake } = LEVEL[level];
  const mine = Array.from({ length: PER_SIDE }, (_, i) => (side === "home" ? i : i + PER_SIDE));
  const goalX = side === "home" ? PITCH_W : 0;
  const forward = side === "home" ? 1 : -1;
  // Buttons behind the ball first: they push it the right way.
  const order = [...mine].sort((a, b) => rank(a) - rank(b));
  function rank(i: number) {
    const b = table.buttons[i];
    return dist(b, table.ball) + ((table.ball.x - b.x) * forward < 0 ? 600 : 0);
  }
  let best: { shot: Flick; score: number } | null = null;
  for (let n = 0; n < tries; n++) {
    const button = order[Math.min(PER_SIDE - 1, Math.floor(rng() * rng() * PER_SIDE))];
    const from = table.buttons[button];
    // Where the button's center must be when it touches the ball, for the ball to leave towards this spot of the goal.
    const spot = { x: goalX, y: GOAL_TOP + 18 + rng() * (GOAL_BOTTOM - GOAL_TOP - 36) };
    const line = towards(spot, table.ball, 1);
    const contact = { x: table.ball.x + line.vx * (BUTTON_R + BALL_R - 1), y: table.ball.y + line.vy * (BUTTON_R + BALL_R - 1) };
    const v = towards(from, n % 4 === 3 ? table.ball : contact, MAX_SPEED * (0.35 + rng() * 0.65));
    const shot = tidyFlick(button, v.vx, v.vy);
    if (!shot) continue;
    const score = judge(table, shot, side, touches);
    if (!best || score > best.score) best = { shot, score };
  }
  const idea = best?.shot ?? { button: order[0], ...towards(table.buttons[order[0]], table.ball, MAX_SPEED / 2) };
  const off = (rng() - 0.5) * 2 * shake;
  const power = 1 + (rng() - 0.5) * shake;
  return tidyFlick(idea.button, (idea.vx - idea.vy * off) * power, (idea.vy + idea.vx * off) * power) ?? { button: idea.button, vx: 200 * forward, vy: 0 };
}
