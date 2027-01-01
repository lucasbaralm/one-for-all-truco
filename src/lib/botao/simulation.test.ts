import { describe, expect, it } from "vitest";
import { addBotSeat } from "@/lib/roomkit/seats";
import type { BotLevel } from "@/lib/roomkit/seats";
import { manualClock, mulberry32 } from "@/lib/testing/clock";
import { chooseFlick } from "./bot";
import { BotaoController } from "./controller";
import { BotaoState, createLobby, newPlayer } from "./engine";
import { PER_SIDE, kickOff, playFlick } from "./physics";

function play(levels: [BotLevel, BotLevel], seed: number) {
  const clock = manualClock();
  let lobby = createLobby();
  for (const level of levels) lobby = (addBotSeat(lobby, level, 2, ["A", "B"], newPlayer) as { ok: true; state: BotaoState }).state;
  const c = new BotaoController({ ...lobby, hostId: "ana" }, { rng: mulberry32(seed), now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer });
  c.dispatch("ana", { type: "start" });
  const ended = clock.runAll(5000);
  return { s: c.state, ended };
}

describe("o bot", () => {
  it("só peteleca botões do próprio lado, e quase sempre acerta a bola na saída", () => {
    for (const side of ["home", "away"] as const) {
      let ball = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const shot = chooseFlick(kickOff(side), side, 0, "hard", mulberry32(seed));
        expect(shot.button < PER_SIDE).toBe(side === "home");
        if (playFlick(kickOff(side), shot).first === "ball") ball++;
      }
      expect(ball).toBeGreaterThanOrEqual(10);
    }
  });

  it("partidas inteiras: sempre acabam, com 2 a 5 gols em média, e o difícil ganha do fácil", () => {
    let hard = 0;
    let goals = 0;
    const total = 24;
    for (let seed = 1; seed <= total; seed++) {
      const r = play(seed % 2 ? ["hard", "easy"] : ["easy", "hard"], seed);
      expect([seed, r.ended, r.s.phase]).toEqual([seed, true, "game_over"]);
      goals += r.s.players[0].goals + r.s.players[1].goals;
      if (r.s.players.find((p) => p.id === r.s.winnerId)?.bot === "hard") hard++;
    }
    expect(hard / total).toBeGreaterThan(0.75);
    expect(goals / total).toBeGreaterThan(2);
    expect(goals / total).toBeLessThan(5.5);
  }, 60_000);
});
