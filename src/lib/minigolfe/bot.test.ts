import { describe, expect, it } from "vitest";
import { type BotLevel } from "@/lib/roomkit/seats";
import { mulberry32 } from "@/lib/testing/clock";
import { choosePutt, distanceToCup } from "./bot";
import { LIMIT } from "./engine";
import { HOLES, holeOf } from "./holes";
import { MAX_SPEED, MIN_SPEED, playPutt } from "./physics";

/** Plays one hole alone; strokes, or LIMIT + 1. */
function playHole(id: string, level: BotLevel, rng: () => number): number {
  const hole = holeOf(id);
  let ball = hole.tee;
  let at = Math.floor(rng() * 9000);
  for (let strokes = 1; strokes <= LIMIT; strokes++) {
    const v = choosePutt(hole, ball, at, level, rng);
    const r = playPutt(hole, ball, v.x, v.y, at);
    if (r.how === "cup") return strokes;
    if (r.how === "water") strokes++;
    else ball = r.end;
    at += r.ms + 2000;
  }
  return LIMIT + 1;
}

describe("robôs do minigolfe", () => {
  it("a distância até o buraco dá a volta nas cercas", () => {
    const h = holeOf("caracol");
    expect(distanceToCup(h, h.cup)).toBeLessThan(30);
    expect(distanceToCup(h, h.tee)).toBeGreaterThan(1800);
    expect(Math.hypot(h.cup.x - h.tee.x, h.cup.y - h.tee.y)).toBeLessThan(600);
  });

  it("toda tacada é válida", () => {
    const rng = mulberry32(5);
    for (const hole of HOLES) {
      for (const level of ["easy", "medium", "hard"] as const) {
        const v = choosePutt(hole, hole.tee, 0, level, rng);
        expect(Number.isInteger(v.x) && Number.isInteger(v.y)).toBe(true);
        expect(Math.hypot(v.x, v.y)).toBeGreaterThanOrEqual(MIN_SPEED);
        expect(Math.hypot(v.x, v.y)).toBeLessThanOrEqual(MAX_SPEED + 1);
      }
    }
  });

  it("o difícil fecha todo buraco dentro do limite quase sempre, e bate o fácil com folga", () => {
    const rng = mulberry32(21);
    const GAMES = 8;
    let hard = 0;
    let easy = 0;
    for (const { id } of HOLES) {
      const strokes = Array.from({ length: GAMES }, () => playHole(id, "hard", rng));
      expect(strokes.filter((s) => s <= LIMIT).length, id).toBeGreaterThanOrEqual(GAMES - 1);
      hard += strokes.reduce((a, b) => a + b, 0);
      for (let i = 0; i < GAMES; i++) easy += playHole(id, "easy", rng);
    }
    expect(easy / hard).toBeGreaterThan(1.35);
  }, 60_000);
});
