import { describe, expect, it } from "vitest";
import { manualClock, mulberry32 } from "@/lib/testing/clock";
import { DECK } from "./cards";
import { ConchavoController } from "./controller";
import { type BotLevel, type ConchavoState, addBot, createLobby } from "./engine";

// Whole matches between bots: they always end, no card or coin appears out of nowhere, and the levels mean something.

function play(levels: BotLevel[], seed: number) {
  const clock = manualClock();
  let moves = 0;
  const bad: string[] = [];
  const check = (s: ConchavoState) => {
    moves++;
    if (s.phase !== "playing") return;
    const cards = [...s.deck, ...s.players.flatMap((p) => [...p.hand, ...p.lost]), ...(s.step.k === "swap" ? [s.step.drawn] : [])].sort((a, b) => a - b);
    if (cards.join() !== DECK.join()) bad.push(`cartas: ${cards.join()}`);
    if (s.players.some((p) => p.coins < 0)) bad.push("moedas negativas");
    if (s.players.some((p) => p.hand.length + p.lost.length !== 2)) bad.push("aliados");
  };
  let lobby = createLobby();
  for (const level of levels) lobby = (addBot(lobby, level) as { ok: true; state: ConchavoState }).state;
  // Only bots at the table: somebody outside it presses "start".
  const c = new ConchavoController({ ...lobby, hostId: "ana" }, { rng: mulberry32(seed), now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, onChange: check });
  c.dispatch("ana", { type: "start" });
  const ended = clock.runAll(20_000);
  return { s: c.state, ended, moves, bad, ms: clock.now() };
}

describe("partidas inteiras entre bots", () => {
  it("de 2 a 6 na mesa: sempre acabam, com as 18 cartas e sem moeda negativa", () => {
    for (let n = 2; n <= 6; n++) {
      for (let seed = 1; seed <= 60; seed++) {
        const levels = Array.from({ length: n }, (_, i) => (["easy", "medium", "hard"] as const)[(i + seed) % 3]);
        const r = play(levels, seed * 7 + n);
        expect(r.bad).toEqual([]);
        expect([n, seed, r.ended, r.s.phase]).toEqual([n, seed, true, "game_over"]);
        expect(r.s.standings!.map((x) => x.place)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
        expect(r.s.standings![0].allies).toBeGreaterThan(0);
        expect(r.s.standings!.slice(1).every((x) => x.allies === 0)).toBe(true);
      }
    }
  });

  it("o difícil ganha do fácil na maioria das vezes", () => {
    let hard = 0;
    const total = 400;
    for (let seed = 1; seed <= total; seed++) {
      const swap = seed % 2 === 0;
      const r = play(swap ? ["hard", "easy"] : ["easy", "hard"], seed);
      if (r.s.players.find((p) => p.id === r.s.winnerId)!.bot === "hard") hard++;
    }
    expect(hard / total).toBeGreaterThan(0.55);
  });
});
