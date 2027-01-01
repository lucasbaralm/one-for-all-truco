import { describe, expect, it } from "vitest";
import type { BotLevel } from "@/lib/roomkit/seats";
import { addBotSeat } from "@/lib/roomkit/seats";
import { manualClock, mulberry32 } from "@/lib/testing/clock";
import { MinasController } from "./controller";
import { type FieldId, MAX_PLAYERS, type MinasState, TIMING, createLobby, newPlayer } from "./engine";

function room(seed = 1, onChange?: (s: MinasState) => void, initial = createLobby()) {
  const clock = manualClock();
  const c = new MinasController(initial, { rng: mulberry32(seed), now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, onChange });
  return { c, clock };
}
const join = (c: MinasController, ...names: string[]) => names.forEach((name) => c.dispatch(name, { type: "join", name }));
const of = (s: MinasState, id: string) => s.players.find((p) => p.id === id)!;
const opened = (s: MinasState, id: string) => of(s, id).open.filter(Boolean).length;

function botsOnly(levels: BotLevel[], field: FieldId, seed: number) {
  let lobby = createLobby();
  for (const level of levels) lobby = (addBotSeat(lobby, level, MAX_PLAYERS, ["A", "B", "C", "D", "E", "F"], newPlayer) as { ok: true; state: MinasState }).state;
  // Only bots at the table: somebody outside it presses "start".
  const { c, clock } = room(seed, undefined, { ...lobby, hostId: "ana", field });
  c.dispatch("ana", { type: "start" });
  const ended = clock.runAll(20_000);
  return { s: c.state, ended };
}

describe("a sala", () => {
  it("só o host escolhe o campo e começa", () => {
    const { c } = room();
    join(c, "ana", "bia");
    expect(c.dispatch("bia", { type: "set_field", field: "large" })).toEqual({ ok: false, error: "not_host" });
    expect(c.dispatch("ana", { type: "set_field", field: "large" }).ok).toBe(true);
    expect(c.dispatch("bia", { type: "start" })).toEqual({ ok: false, error: "not_host" });
    expect(c.dispatch("ana", { type: "start" }).ok).toBe(true);
    expect([c.state.phase, c.state.field, c.state.mines.length]).toEqual(["playing", "large", 224]);
    expect(c.dispatch("ana", { type: "nada" } as never)).toEqual({ ok: false, error: "unknown_message" });
  });
  it("clicar no que já está aberto não manda estado de novo", () => {
    let changes = 0;
    const { c, clock } = room(2, () => changes++);
    join(c, "ana", "bia");
    c.dispatch("ana", { type: "start" });
    clock.advance(TIMING.COUNTDOWN_MS);
    const before = changes;
    const at = of(c.state, "ana").open.findIndex(Boolean);
    for (let i = 0; i < 5; i++) c.dispatch("ana", { type: "open", at });
    expect(changes).toBe(before);
  });
  it("quem cai volta e continua do mesmo ponto; o jogo não para pelos outros", () => {
    const { c, clock } = room(3);
    join(c, "ana", "bia");
    c.dispatch("ana", { type: "start" });
    clock.advance(TIMING.COUNTDOWN_MS);
    c.dispatch("bia", { type: "open", at: c.state.mines.findIndex((m, i) => !m && !of(c.state, "bia").open[i]) });
    const had = opened(c.state, "bia");
    c.setConnected("bia", false);
    expect(c.dispatch("ana", { type: "flag", at: of(c.state, "ana").open.findIndex((o) => !o) }).ok).toBe(true);
    join(c, "bia");
    expect([of(c.state, "bia").connected, opened(c.state, "bia")]).toEqual([true, had]);
  });
  it("o tempo máximo encerra a partida parada", () => {
    const { c, clock } = room(4);
    join(c, "ana", "bia");
    c.dispatch("ana", { type: "start" });
    clock.advance(TIMING.COUNTDOWN_MS + TIMING.LIMIT_MS - 1);
    expect(c.state.phase).toBe("playing");
    clock.advance(1);
    expect(c.state.phase).toBe("game_over");
    expect(c.dispatch("bia", { type: "rematch" }).ok).toBe(true);
    expect(c.state.phase).toBe("lobby");
  });
});

describe("os bots", () => {
  it("esperam a contagem, e mantêm o próprio ritmo enquanto alguém clica sem parar", () => {
    const { c, clock } = room(5);
    join(c, "ana");
    c.dispatch("ana", { type: "set_field", field: "large" });
    c.dispatch("ana", { type: "add_bot", level: "medium" });
    c.dispatch("ana", { type: "start" });
    const born = opened(c.state, "bot:1");
    clock.advance(TIMING.COUNTDOWN_MS);
    expect(opened(c.state, "bot:1")).toBe(born);
    // Ana puts and takes a flag 10 times a second for a minute.
    const at = of(c.state, "ana").open.findIndex((o) => !o);
    let moves = 0;
    let last = born;
    for (let i = 0; i < 600; i++) {
      clock.advance(100);
      c.dispatch("ana", { type: "flag", at });
      const now = opened(c.state, "bot:1");
      if (now !== last) moves++;
      last = now;
    }
    const [min, max] = TIMING.BOT.medium;
    expect(moves).toBeGreaterThanOrEqual(Math.floor(60_000 / max) - 8);
    expect(moves).toBeLessThanOrEqual(Math.ceil(60_000 / min));
  });
  it("sala vazia: tudo para, e na volta eles não jogam todos de uma vez", () => {
    const { c, clock } = room(6);
    join(c, "ana");
    for (let i = 0; i < 3; i++) c.dispatch("ana", { type: "add_bot", level: "easy" });
    c.dispatch("ana", { type: "start" });
    clock.advance(TIMING.COUNTDOWN_MS + 5000);
    c.setPaused(true);
    const frozen = c.state;
    clock.advance(60_000);
    expect(c.state).toBe(frozen);
    c.setPaused(false);
    clock.advance(TIMING.BOT.easy[0] - 100);
    expect(c.state).toBe(frozen);
    clock.advance(TIMING.BOT.easy[1]);
    expect(c.state).not.toBe(frozen);
  });
  it("partidas inteiras sempre acabam com alguém em 100%, e o nível faz diferença", () => {
    let hard = 0;
    const times: Record<BotLevel, number[]> = { easy: [], medium: [], hard: [] };
    const total = 40;
    for (let seed = 1; seed <= total; seed++) {
      const r = botsOnly(seed % 2 ? ["hard", "easy", "medium"] : ["easy", "medium", "hard"], (["small", "medium", "large"] as const)[seed % 3], seed);
      expect([seed, r.ended, r.s.phase, r.s.standings![0].percent]).toEqual([seed, true, "game_over", 100]);
      if (of(r.s, r.s.winnerId!).bot === "hard") hard++;
    }
    for (const level of ["easy", "medium", "hard"] as const) for (let seed = 1; seed <= 12; seed++) times[level].push(botsOnly([level, level], "medium", seed).s.tookMs / 1000);
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(hard / total).toBeGreaterThan(0.85);
    expect(mean(times.hard)).toBeLessThan(mean(times.medium));
    expect(mean(times.medium)).toBeLessThan(mean(times.easy));
    // A person has a chance: nobody clears the "Sítio" in half a minute, and the easy one takes a while.
    expect([Math.min(...times.hard) > 30, mean(times.easy) > 120]).toEqual([true, true]);
  });
});
