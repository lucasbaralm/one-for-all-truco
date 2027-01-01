import { describe, expect, it } from "vitest";
import { manualClock, mulberry32 } from "@/lib/testing/clock";
import { MemoriaController, nextAutoAction } from "./controller";
import type { BotLevel, MemoriaState } from "./engine";
import { TIMING } from "./timing";

function setup(seed = 1, speed = 1) {
  const clock = manualClock();
  const changes: MemoriaState[] = [];
  const kicked: string[] = [];
  const c = new MemoriaController(undefined, { rng: mulberry32(seed), now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, speed, onChange: (s) => changes.push(s), onKick: (id) => kicked.push(id) });
  for (const id of ["ana", "bia"]) c.dispatch(id, { type: "join", name: id });
  return { c, clock, changes, kicked };
}
const turnOf = (c: MemoriaController) => c.state.players[c.state.turn].id;
const pairOf = (s: MemoriaState, at: number) => s.board.findIndex((f, i) => i !== at && f === s.board[at]);
const missOf = (s: MemoriaState, at: number) => s.board.findIndex((f) => f !== s.board[at]);

describe("permissões", () => {
  it("só o host mexe na sala; ninguém começa sozinho", () => {
    const { c, kicked } = setup();
    for (const m of [{ type: "start" }, { type: "set_pairs", pairs: 8 }, { type: "set_deck", deck: "comidas" }, { type: "add_bot", level: "easy" }, { type: "kick", playerId: "ana" }] as const) expect(c.dispatch("bia", m)).toEqual({ ok: false, error: "not_host" });
    expect(c.dispatch("ana", { type: "set_deck", deck: "comidas" }).ok).toBe(true);
    c.dispatch("ana", { type: "kick", playerId: "bia" });
    expect([kicked, c.state.players.length]).toEqual([["bia"], 1]);
    expect(c.dispatch("ana", { type: "start" })).toEqual({ ok: false, error: "not_enough_players" });
    expect(c.dispatch("ana", { type: "rematch" })).toEqual({ ok: false, error: "not_game_over" });
    expect(c.dispatch("ana", { type: "nada" } as never)).toEqual({ ok: false, error: "unknown_message" });
  });
  it("bot entra, muda de nível e sai", () => {
    const { c } = setup();
    c.dispatch("ana", { type: "add_bot", level: "easy" });
    c.dispatch("ana", { type: "set_bot_level", botId: "bot:1", level: "hard" });
    expect(c.state.players[2].bot).toBe("hard");
    expect(c.dispatch("ana", { type: "remove_bot", botId: "bia" })).toEqual({ ok: false, error: "not_a_bot" });
    c.dispatch("ana", { type: "remove_bot", botId: "bot:1" });
    expect(c.state.players).toHaveLength(2);
  });
});

describe("o que acontece sozinho", () => {
  it("as cartas diferentes ficam à vista e depois voltam; o par segue mais rápido", () => {
    const { c, clock } = setup();
    c.dispatch("ana", { type: "start" });
    const first = turnOf(c);
    c.dispatch(first, { type: "flip", at: 0 });
    c.dispatch(first, { type: "flip", at: missOf(c.state, 0) });
    clock.advance(TIMING.MISS_MS - 1);
    expect(c.state.open).toHaveLength(2);
    clock.advance(1);
    expect(c.state.open).toHaveLength(0);
    const second = turnOf(c);
    expect(second).not.toBe(first);
    c.dispatch(second, { type: "flip", at: 0 });
    c.dispatch(second, { type: "flip", at: pairOf(c.state, 0) });
    clock.advance(TIMING.PAIR_MS);
    expect([turnOf(c), c.state.open.length]).toEqual([second, 0]);
  });
  it("quem demora perde a vez; virar a primeira carta dá tempo novo", () => {
    const { c, clock } = setup();
    c.dispatch("ana", { type: "start" });
    const first = turnOf(c);
    clock.advance(TIMING.FLIP_MS - 10);
    c.dispatch(first, { type: "flip", at: 0 });
    clock.advance(TIMING.FLIP_MS - 10);
    expect(turnOf(c)).toBe(first);
    clock.advance(10);
    expect([turnOf(c) === first, c.state.open]).toEqual([false, []]);
  });
  it("quem caiu é pulado logo, e volta a jogar quando chega", () => {
    const { c, clock } = setup();
    c.dispatch("ana", { type: "start" });
    const first = turnOf(c);
    c.setConnected(first, false);
    clock.advance(TIMING.DISCONNECTED_MS);
    expect(turnOf(c)).not.toBe(first);
    c.setConnected(first, true);
    clock.advance(TIMING.FLIP_MS);
    clock.advance(TIMING.DISCONNECTED_MS);
    expect(turnOf(c)).toBe(first);
  });
  it("sala vazia não anda, e quem volta tem o tempo inteiro", () => {
    const { c, clock } = setup();
    c.dispatch("ana", { type: "start" });
    const first = turnOf(c);
    c.setPaused(true);
    expect(clock.pending()).toBe(0);
    clock.advance(600_000);
    c.setPaused(false);
    expect([turnOf(c), c.state.deadline - clock.now()]).toEqual([first, TIMING.FLIP_MS]);
  });
  it("nada muda, nada é enviado", () => {
    const { c, changes } = setup();
    const n = changes.length;
    c.setConnected("ana", true);
    c.setConnected("ninguém", false);
    c.dispatch("ana", { type: "emoji", emoji: "👏" });
    expect(changes).toHaveLength(n);
  });
  it("a velocidade dos testes divide as esperas", () => {
    const { c, clock } = setup(1, 4);
    c.dispatch("ana", { type: "start" });
    const first = turnOf(c);
    clock.advance(TIMING.FLIP_MS / 4);
    expect(turnOf(c)).not.toBe(first);
    expect(nextAutoAction({ ...c.state, phase: "lobby" }, 0, () => 0)).toBeNull();
  });
  it("sala que acabou e esvaziou recomeça pra quem chega", () => {
    const { c } = setup();
    c.dispatch("ana", { type: "start" });
    c.state = { ...c.state, phase: "game_over", players: c.state.players.map((p) => ({ ...p, connected: false })) };
    expect(c.dispatch("caio", { type: "join", name: "caio" }).ok).toBe(true);
    expect([c.state.phase, c.state.players.map((p) => p.id)]).toEqual(["lobby", ["caio"]]);
  });
});

describe("partidas inteiras", () => {
  function run(levels: BotLevel[], seed: number, pairs: number) {
    const { c, clock } = setup(seed);
    c.dispatch("ana", { type: "kick", playerId: "bia" });
    c.dispatch("ana", { type: "set_pairs", pairs });
    for (const level of levels) c.dispatch("ana", { type: "add_bot", level });
    c.dispatch("ana", { type: "start" });
    // Ana left: her turns are skipped and the bots finish.
    c.leave("ana");
    return { ended: clock.runAll(20_000), s: c.state };
  }
  it("sempre acabam, com todos os pares levados", () => {
    for (const pairs of [8, 12, 18, 24]) {
      for (let seed = 1; seed <= 12; seed++) {
        const { ended, s } = run((["easy", "medium", "hard", "easy", "medium"] as const).slice(0, 1 + (seed % 5)), seed, pairs);
        expect([ended, s.phase, s.players.reduce((n, p) => n + p.pairs, 0)]).toEqual([true, "game_over", pairs]);
        expect(s.standings!.map((x) => x.pairs)).toEqual(s.standings!.map((x) => x.pairs).sort((a, b) => b - a));
      }
    }
  });
  it("o difícil ganha do fácil na maioria das vezes", () => {
    let hard = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const { s } = run(seed % 2 ? ["hard", "easy"] : ["easy", "hard"], seed, 12);
      if (s.players.find((p) => p.id === s.winnerId)!.bot === "hard") hard++;
    }
    expect(hard).toBeGreaterThan(80);
  });
});
