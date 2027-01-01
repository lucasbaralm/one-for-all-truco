import { describe, expect, it } from "vitest";
import type { BotLevel } from "@/lib/roomkit/seats";
import { manualClock, mulberry32 } from "@/lib/testing/clock";
import { MinigolfeController } from "./controller";
import { LIMIT, type MinigolfeState, TIMING, UNFINISHED, createLobby } from "./engine";

function room({ people = ["ana"], bots = [] as BotLevel[], holes = 3, seed = 1, speed }: { people?: string[]; bots?: BotLevel[]; holes?: number; seed?: number; speed?: number } = {}) {
  const clock = manualClock();
  const seen: MinigolfeState[] = [];
  const c = new MinigolfeController(createLobby(), { rng: mulberry32(seed), now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, onChange: (s) => seen.push(s), speed });
  for (const name of people) c.dispatch(name, { type: "join", name });
  for (const level of bots) c.dispatch(people[0], { type: "add_bot", level });
  c.dispatch(people[0], { type: "set_holes", holes });
  const begin = () => c.dispatch(people[0], { type: "start" });
  return { c, clock, seen, begin };
}

describe("controlador do minigolfe", () => {
  it("só o host escolhe os buracos", () => {
    const { c } = room({ people: ["ana", "bia"] });
    expect(c.dispatch("bia", { type: "set_holes", holes: 9 })).toEqual({ ok: false, error: "not_host" });
    expect(c.dispatch("ana", { type: "set_holes", holes: 9 }).ok).toBe(true);
    expect(c.state.holes).toBe(9);
  });

  it("partidas inteiras entre robôs sempre acabam, com o cartão completo", () => {
    for (const [seed, holes] of [[1, 3], [2, 6], [3, 9]]) {
      const { c, clock, begin } = room({ bots: ["easy", "medium", "hard", "hard"], holes, seed });
      begin();
      expect(clock.runAll(5000)).toBe(true);
      expect(c.state.phase).toBe("game_over");
      expect(c.state.standings).toHaveLength(5);
      for (const p of c.state.players) {
        expect(p.card).toHaveLength(holes);
        expect(p.card.every((n) => n >= 1 && n <= UNFINISHED)).toBe(true);
      }
      // nobody putted for Ana: every hole ran out of time
      expect(c.state.players[0].card.every((n) => n === UNFINISHED)).toBe(true);
    }
  }, 30_000);

  it("a tacada de uma pessoa não atrasa a dos robôs", () => {
    const { c, clock, begin } = room({ people: ["ana"], bots: ["easy"] });
    begin();
    // Ana keeps the room busy with messages all the time
    for (let t = 0; t < TIMING.BOT_MAX_MS + 100; t += 100) {
      clock.advance(100);
      c.dispatch("ana", { type: "putt", vx: 60, vy: 0, at: clock.now() });
    }
    expect(c.state.players[1].strokes).toBeGreaterThan(0);
    expect(c.state.players[0].strokes).toBeGreaterThan(1);
  });

  it("a bola conta quando para, sem ninguém pedir", () => {
    const { c, clock, begin } = room({ people: ["ana", "bia"] });
    begin();
    expect(c.dispatch("ana", { type: "putt", vx: 200, vy: 0, at: 0 }).ok).toBe(true);
    const roll = c.state.players[0].roll!;
    clock.advance(roll.ms + TIMING.REST_MS - 1);
    expect(c.state.players[0].rolling).toBe(true);
    clock.advance(1);
    expect(c.state.players[0]).toMatchObject({ rolling: false, ball: roll.end });
  });

  it("o tempo fecha o buraco, o cartão passa sozinho e o jogo acaba", () => {
    const { c, clock, begin } = room({ people: ["ana", "bia"] });
    begin();
    clock.advance(TIMING.HOLE_MS);
    expect(c.state).toMatchObject({ phase: "card", hole: 0 });
    clock.advance(TIMING.CARD_MS);
    expect(c.state).toMatchObject({ phase: "playing", hole: 1 });
    clock.advance(TIMING.HOLE_MS);
    c.dispatch("ana", { type: "ready" });
    c.dispatch("bia", { type: "ready" });
    expect(c.state).toMatchObject({ phase: "playing", hole: 2 });
    clock.advance(TIMING.HOLE_MS + TIMING.LAST_CARD_MS);
    expect(c.state).toMatchObject({ phase: "game_over", winnerId: null });
    expect(clock.pending()).toBe(0);
  });

  it("quem caiu não segura o buraco quando os outros já terminaram", () => {
    const { c, clock, begin } = room({ people: ["ana", "bia"] });
    begin();
    c.setConnected("bia", false);
    for (let i = 0; i < LIMIT; i++) {
      expect(c.dispatch("ana", { type: "putt", vx: -100, vy: 0, at: clock.now() }).ok).toBe(true);
      clock.advance(3000);
    }
    expect(c.state.players[0].done).toBe(true);
    clock.advance(TIMING.AWAY_MS);
    expect(c.state.phase).toBe("card");
    expect(clock.now()).toBeLessThan(TIMING.HOLE_MS);
  });

  it("todo mundo fora: para tudo, e na volta o buraco tem o tempo todo de novo", () => {
    const { c, clock, begin } = room({ people: ["ana", "bia"] });
    begin();
    c.setPaused(true);
    clock.advance(TIMING.HOLE_MS * 5);
    expect(c.state).toMatchObject({ phase: "playing", hole: 0 });
    c.setPaused(false);
    expect(c.state.deadline).toBe(clock.now() + TIMING.HOLE_MS);
    expect(c.dispatch("ana", { type: "putt", vx: 200, vy: 0, at: clock.now() }).ok).toBe(true);
  });

  it("acelerado (testes), o relógio do jogo e o da tacada andam juntos", () => {
    const { c, clock, begin } = room({ people: ["ana", "bia"], speed: 4 });
    clock.advance(1000);
    begin();
    clock.advance(500);
    c.dispatch("ana", { type: "putt", vx: 200, vy: 0, at: 2000 });
    const roll = c.state.players[0].roll!;
    expect(roll.at).toBe(2000);
    clock.advance(Math.ceil((roll.ms + TIMING.REST_MS) / 4));
    expect(c.state.players[0].rolling).toBe(false);
  });

  it("mensagem que não muda nada não avisa ninguém", () => {
    const { c, seen, begin } = room({ people: ["ana", "bia"] });
    begin();
    const before = seen.length;
    for (const m of [{ type: "ready" }, { type: "putt", vx: 0, vy: 0, at: 0 }, { type: "putt" }, { type: "xis" }]) expect(c.dispatch("ana", m as never).ok).toBe(false);
    expect(seen.length).toBe(before);
  });
});
