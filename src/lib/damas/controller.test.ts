import { describe, expect, it } from "vitest";
import { manualClock, mulberry32 } from "@/lib/testing/clock";
import { DamasController } from "./controller";
import type { DamasState } from "./engine";
import { TIMING } from "./timing";

function room(speed = 1) {
  const clock = manualClock();
  const changes: DamasState[] = [];
  const kicked: string[] = [];
  const c = new DamasController(undefined, {
    rng: mulberry32(5), now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, speed,
    onChange: (s) => changes.push(s),
    onKick: (id) => kicked.push(id),
  });
  const say = (id: string, m: Parameters<DamasController["dispatch"]>[1]) => {
    const r = c.dispatch(id, m);
    return r.ok ? "ok" : r.error;
  };
  return { clock, changes, kicked, c, say };
}

describe("quem pode o quê", () => {
  it("só o host põe bot, expulsa e começa", () => {
    const { c, say, kicked } = room();
    say("ana", { type: "join", name: "Ana" });
    say("bia", { type: "join", name: "Bia" });
    expect(say("bia", { type: "start" })).toBe("not_host");
    expect(say("bia", { type: "add_bot", level: "easy" })).toBe("not_host");
    expect(say("bia", { type: "kick", playerId: "ana" })).toBe("not_host");
    expect(say("ana", { type: "kick", playerId: "ana" })).toBe("not_in_room");
    expect(say("ana", { type: "kick", playerId: "bia" })).toBe("ok");
    expect(kicked).toEqual(["bia"]);
    expect(say("ana", { type: "start" })).toBe("not_enough_players");
    expect(say("ana", { type: "add_bot", level: "medium" })).toBe("ok");
    expect(say("ana", { type: "remove_bot", botId: "ana" })).toBe("not_a_bot");
    expect(say("ana", { type: "remove_bot", botId: "bot:1" })).toBe("ok");
    expect(c.state.players.map((p) => p.id)).toEqual(["ana"]);
    expect(say("ana", { type: "voar" } as never)).toBe("unknown_message");
  });

  it("mensagem torta não derruba nem muda nada", () => {
    const { say, changes } = room();
    say("ana", { type: "join", name: "Ana" });
    say("bia", { type: "join", name: "Bia" });
    say("ana", { type: "start" });
    const n = changes.length;
    for (const m of [{ type: "move" }, { type: "move", from: "x", path: [] }, { type: "move", from: 40, path: "33" }, { type: "move", from: 40, path: [999] }]) {
      for (const id of ["ana", "bia"]) expect(say(id, m as never)).not.toBe("ok");
    }
    expect(say("ana", { type: "emoji", emoji: "👏" })).toBe("ok");
    expect(changes).toHaveLength(n);
  });
});

describe("o bot joga sozinho", () => {
  it("espera um pouco, e mais o tempo da animação do último lance", () => {
    const { c, clock, say } = room();
    say("ana", { type: "join", name: "Ana" });
    say("ana", { type: "add_bot", level: "easy" });
    say("ana", { type: "start" });
    if (c.state.whiteId === "ana") {
      const m = { from: 40, path: [33] };
      expect(say("ana", { type: "move", ...m })).toBe("ok");
    }
    const before = c.state.moveNo;
    clock.advance(TIMING.BOT_THINK_MIN_MS - 1);
    expect(c.state.moveNo).toBe(before);
    clock.advance(TIMING.BOT_THINK_MAX_MS + TIMING.HOP_MS);
    expect(c.state.moveNo).toBe(before + 1);
    // My turn now: nothing else happens on its own.
    expect(clock.pending()).toBe(0);
  });

  it("sala vazia pausa o bot", () => {
    const { c, clock, say } = room();
    say("ana", { type: "join", name: "Ana" });
    say("ana", { type: "add_bot", level: "easy" });
    say("ana", { type: "start" });
    if (c.state.whiteId === "ana") say("ana", { type: "move", from: 40, path: [33] });
    const before = c.state.moveNo;
    c.setPaused(true);
    clock.advance(60_000);
    expect(c.state.moveNo).toBe(before);
    c.setPaused(false);
    clock.advance(5000);
    expect(c.state.moveNo).toBe(before + 1);
  });

  it("dois bots jogam uma partida inteira, dos dois lados do tabuleiro", () => {
    const { c, clock, say } = room();
    say("ana", { type: "join", name: "Ana" });
    say("ana", { type: "add_bot", level: "medium" });
    const bot = c.state.players[1];
    c.state = { ...c.state, players: [{ ...bot, id: "bot:2", bot: "easy" }, bot] };
    say("ana", { type: "start" });
    expect(clock.runAll(2000)).toBe(true);
    expect(c.state.phase).toBe("game_over");
    expect(c.state.reason).toMatch(/stuck|quiet|repeat/);
  }, 30_000);
});

describe("abandono e revanche", () => {
  it("o relógio do abandono é o do jogo (acelerado nos testes)", () => {
    const { c, clock, say } = room(4);
    say("ana", { type: "join", name: "Ana" });
    say("bia", { type: "join", name: "Bia" });
    say("ana", { type: "start" });
    c.setConnected("bia", false);
    clock.advance(TIMING.AWAY_MS / 4 - 10);
    expect(say("ana", { type: "claim" })).toBe("still_waiting");
    clock.advance(10);
    expect(say("ana", { type: "claim" })).toBe("ok");
    expect(c.state).toMatchObject({ winnerId: "ana", reason: "away" });
    // Bia is still gone: the lobby has only Ana.
    expect(say("caio", { type: "rematch" })).toBe("not_game_over");
    expect(say("ana", { type: "rematch" })).toBe("ok");
    expect(c.state.players.map((p) => p.id)).toEqual(["ana"]);
  });

  it("sala terminada e vazia recomeça com quem chegar", () => {
    const { c, say } = room();
    say("ana", { type: "join", name: "Ana" });
    say("bia", { type: "join", name: "Bia" });
    say("ana", { type: "start" });
    say("bia", { type: "resign" });
    c.leave("ana");
    c.leave("bia");
    expect(say("caio", { type: "join", name: "Caio" })).toBe("ok");
    expect(c.state).toMatchObject({ phase: "lobby", hostId: "caio" });
  });
});
