import { describe, expect, it } from "vitest";
import type { FeedInput } from "@/lib/feed";
import { manualClock } from "@/lib/testing/clock";
import { SeatController } from "./controller";
import { diffWith } from "./feed";
import { type Seat, type SeatResult, type Seated, botMessages, fail, parseBots } from "./seats";

// The kit is tested with a tiny game invented here: whoever plays adds 1; at 3 the match ends. Bots play every second and
// a turn passes by itself after 10.

interface P extends Seat {
  points: number;
}
interface S extends Seated<P> {
  phase: "lobby" | "playing" | "game_over";
  turn: number;
  started: number;
}
type M = { type: "add" } | { type: "nothing" };

const lobby = (): S => ({ phase: "lobby", players: [], hostId: null, turn: 0, started: 0 });

class Tiny extends SeatController<P, S, M> {
  protected readonly seats = { min: 2, max: 3, botNames: ["Robô A", "Robô B"] };
  protected newPlayer(seat: Seat) {
    return { ...seat, points: 0 };
  }
  protected start(state: S): SeatResult<S> {
    return { ok: true, state: { ...state, phase: "playing", started: this.clock() } };
  }
  protected toLobby(state: S) {
    return { ...lobby(), players: state.players.filter((p) => p.connected).map((p) => ({ ...p, points: 0 })), hostId: state.hostId };
  }
  protected refreshed(state: S) {
    return state.phase === "playing" ? { ...state, started: this.clock() } : state;
  }
  protected play(id: string, m: M): SeatResult<S> {
    const s = this.state;
    if (m.type === "nothing") return { ok: true, state: s };
    if (m.type !== "add") return fail("unknown_message");
    if (s.phase !== "playing" || s.players[s.turn].id !== id) return fail("not_your_turn");
    const players = s.players.map((p) => (p.id === id ? { ...p, points: p.points + 1 } : p));
    return { ok: true, state: { ...s, players, turn: (s.turn + 1) % players.length, phase: players.some((p) => p.points === 3) ? "game_over" : "playing" } };
  }
  protected schedule() {
    const p = this.state.players[this.state.turn];
    if (p.bot) return this.after(1000, () => this.play(p.id, { type: "add" }));
    this.after(10_000, () => ({ ok: true, state: { ...this.state, turn: (this.state.turn + 1) % this.state.players.length } }));
  }
}

function room(speed?: number) {
  const clock = manualClock();
  const changes: S[] = [];
  const kicked: string[] = [];
  const c = new Tiny(lobby(), { now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, onChange: (s) => changes.push(s), onKick: (id) => kicked.push(id), speed });
  const join = (name: string) => c.dispatch(name, { type: "join", name });
  return { c, clock, changes, kicked, join };
}

describe("sala de espera comum", () => {
  it("o primeiro vira host, a sala enche e quem já está dentro só atualiza", () => {
    const { c, join } = room();
    for (const n of ["ana", "bia", "caio"]) expect(join(n).ok).toBe(true);
    expect(c.state.hostId).toBe("ana");
    expect(join("duda")).toEqual({ ok: false, error: "room_full" });
    expect(c.dispatch("bia", { type: "join", name: "Bia", avatarUrl: "x.png" }).ok).toBe(true);
    expect(c.state.players.map((p) => p.name)).toEqual(["ana", "Bia", "caio"]);
  });

  it("bots: só o host põe, muda o nível e tira; o nível é conferido e um bot nunca é host", () => {
    const { c, join } = room();
    join("ana");
    join("bia");
    expect(c.dispatch("bia", { type: "add_bot", level: "easy" })).toEqual({ ok: false, error: "not_host" });
    expect(c.dispatch("ana", { type: "add_bot", level: "impossível" as never })).toEqual({ ok: false, error: "bad_level" });
    expect(c.dispatch("ana", { type: "add_bot", level: "easy" }).ok).toBe(true);
    expect(c.dispatch("ana", { type: "set_bot_level", botId: "bot:1", level: "hard" }).ok).toBe(true);
    expect(c.state.players[2]).toMatchObject({ id: "bot:1", name: "Robô A", bot: "hard" });
    expect(c.dispatch("ana", { type: "remove_bot", botId: "bia" })).toEqual({ ok: false, error: "not_a_bot" });
    c.leave("ana");
    expect(c.state.hostId).toBe("bia");
    c.leave("bia");
    expect(c.state.hostId).toBeNull();
  });

  it("expulsar: só o host, nunca a si mesmo, e o servidor é avisado", () => {
    const { c, join, kicked } = room();
    join("ana");
    join("bia");
    expect(c.dispatch("bia", { type: "kick", playerId: "ana" })).toEqual({ ok: false, error: "not_host" });
    expect(c.dispatch("ana", { type: "kick", playerId: "ana" })).toEqual({ ok: false, error: "not_in_room" });
    expect(c.dispatch("ana", { type: "kick", playerId: "bia" }).ok).toBe(true);
    expect([kicked, c.state.players.length]).toEqual([["bia"], 1]);
  });

  it("começar pede host e gente suficiente; no meio, quem chega não senta e quem sai só desconecta", () => {
    const { c, join } = room();
    join("ana");
    expect(c.dispatch("ana", { type: "start" })).toEqual({ ok: false, error: "not_enough_players" });
    join("bia");
    expect(c.dispatch("bia", { type: "start" })).toEqual({ ok: false, error: "not_host" });
    expect(c.dispatch("ana", { type: "start" }).ok).toBe(true);
    expect(c.dispatch("ana", { type: "start" })).toEqual({ ok: false, error: "not_in_lobby" });
    expect(join("caio")).toEqual({ ok: false, error: "game_in_progress" });
    c.dispatch("bia", { type: "leave" });
    expect(c.state.players.map((p) => p.connected)).toEqual([true, false]);
  });

  it("revanche: só depois do fim e só de quem jogou; numa sala acabada e vazia, quem chega recomeça", () => {
    const { c, join, clock } = room();
    join("ana");
    c.dispatch("ana", { type: "add_bot", level: "easy" });
    c.dispatch("ana", { type: "start" });
    expect(c.dispatch("ana", { type: "rematch" })).toEqual({ ok: false, error: "not_game_over" });
    clock.runAll(100);
    expect(c.state.phase).toBe("game_over");
    expect(c.dispatch("bia", { type: "rematch" })).toEqual({ ok: false, error: "not_game_over" });
    c.setConnected("ana", false);
    expect(c.dispatch("bia", { type: "join", name: "bia" }).ok).toBe(true);
    expect([c.state.phase, c.state.players.some((p) => p.id === "ana")]).toEqual(["lobby", false]);
  });
});

describe("relógio e temporizadores comuns", () => {
  it("nada muda, nada é avisado", () => {
    const { c, join, changes } = room();
    join("ana");
    const before = changes.length;
    c.dispatch("ana", { type: "nothing" });
    c.setConnected("ana", true);
    c.dispatch("ana", { type: "emoji", emoji: "🔥" });
    expect(changes.length).toBe(before);
  });

  it("sala vazia para tudo; na volta o tempo recomeça", () => {
    const { c, join, clock } = room();
    join("ana");
    join("bia");
    c.dispatch("ana", { type: "start" });
    c.setPaused(true);
    clock.advance(60_000);
    expect(c.state.turn).toBe(0);
    c.setPaused(false);
    expect(c.state.started).toBe(clock.now());
    clock.advance(9_999);
    expect(c.state.turn).toBe(0);
    clock.advance(1);
    expect(c.state.turn).toBe(1);
  });

  it("speed divide as esperas e acelera o relógio do jogo", () => {
    const { c, join, clock } = room(10);
    join("ana");
    join("bia");
    c.dispatch("ana", { type: "start" });
    clock.advance(1000);
    expect(c.state.turn).toBe(1);
    expect(c.clock()).toBe(clock.now() * 10);
  });
});

describe("link 'contra bots'", () => {
  it("lê e limita o que vem na URL", () => {
    expect(parseBots({}, 5)).toBeUndefined();
    expect(parseBots({ bots: "3", level: "hard" }, 5)).toEqual({ bots: 3, level: "hard" });
    expect(parseBots({ bots: "99", level: "x" }, 5)).toEqual({ bots: 5, level: "medium" });
    expect(parseBots({ bots: "abc" }, 5)).toEqual({ bots: 1, level: "medium" });
  });
  it("manda os ajustes, os bots e o começar, nessa ordem", () => {
    expect(botMessages({ bots: 2, level: "easy" }, [{ type: "x" }]).map((m) => m.type)).toEqual(["x", "add_bot", "add_bot", "start"]);
  });
});

describe("histórico comum", () => {
  const view = (over: object = {}) => ({ phase: "playing", players: [{ id: "ana", name: "Ana", connected: true }, { id: "bia", name: "Bia", connected: true }], gameNumber: 1, eventSeq: 1, events: [{ t: "start" }], ...over });
  const lines = (v: { events: { t: string }[] }): FeedInput[] => v.events.map((e) => ({ text: e.t, tone: "info" }));
  const diff = (a: ReturnType<typeof view> | null, b: ReturnType<typeof view>) => {
    const d = diffWith(lines, a, b, "ana");
    return [d.reset, d.items.map((i) => i.text)];
  };
  it("começo de partida zera a lista; recarregar no meio não inventa nada", () => {
    expect(diff(null, view())).toEqual([true, ["start"]]);
    expect(diff(null, view({ events: [{ t: "gol" }] }))).toEqual([true, []]);
    expect(diff(view({ phase: "lobby" }), view())).toEqual([true, ["start"]]);
    expect(diff(view(), view({ gameNumber: 2, eventSeq: 5 }))).toEqual([true, ["start"]]);
    expect(diff(view(), view({ phase: "lobby" }))).toEqual([true, []]);
  });
  it("só conta o que é novo, e avisa quem caiu ou voltou (menos eu)", () => {
    expect(diff(view(), view())).toEqual([false, []]);
    expect(diff(view(), view({ eventSeq: 2, events: [{ t: "gol" }] }))).toEqual([false, ["gol"]]);
    const gone = view({ players: [{ id: "ana", name: "Ana", connected: false }, { id: "bia", name: "Bia", connected: false }] });
    expect(diff(view(), gone)).toEqual([false, ["📡 Bia desconectou"]]);
    expect(diff(gone, view())).toEqual([false, ["📡 Bia voltou pra partida"]]);
  });
});
