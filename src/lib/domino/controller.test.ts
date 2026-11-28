import { describe, expect, it } from "vitest";
import { manualClock, mulberry32 } from "@/lib/testing/clock";
import { DominoController, nextAutoAction, settleMs } from "./controller";
import { DominoState, createLobby } from "./engine";
import { TIMING } from "./timing";
import { T, game, must } from "./testKit";

function setup(seed = 1, speed?: number) {
  const clock = manualClock();
  const changes: DominoState[] = [];
  const kicked: string[] = [];
  const ctl = new DominoController(createLobby(), {
    rng: mulberry32(seed),
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onChange: (s) => changes.push(s),
    onKick: (id) => kicked.push(id),
    speed,
  });
  return { ctl, clock, changes, kicked };
}

/** Puts a prepared state in the controller (host "a") and starts its timers. */
function load(ctl: DominoController, s: DominoState, bots: Record<string, "easy" | "medium" | "hard"> = {}) {
  ctl.state = { ...s, hostId: "a", players: s.players.map((p) => (bots[p.id] ? { ...p, bot: bots[p.id] } : p)) };
  ctl.resume();
}

describe("permissões do lobby", () => {
  it("só o host mexe nos bots, no alvo, nos lugares, expulsa e começa; começar precisa de 2", () => {
    const { ctl, kicked } = setup();
    ctl.dispatch("ana", { type: "join", name: "Ana" });
    ctl.dispatch("bob", { type: "join", name: "Bob" });
    expect(ctl.dispatch("bob", { type: "add_bot", level: "easy" })).toEqual({ ok: false, error: "not_host" });
    expect(ctl.dispatch("bob", { type: "set_target", target: 3 })).toEqual({ ok: false, error: "not_host" });
    expect(ctl.dispatch("bob", { type: "swap_seats", a: "ana", b: "bob" })).toEqual({ ok: false, error: "not_host" });
    expect(ctl.dispatch("bob", { type: "start" })).toEqual({ ok: false, error: "not_host" });
    expect(ctl.dispatch("bob", { type: "kick", playerId: "ana" })).toEqual({ ok: false, error: "not_host" });
    expect(ctl.dispatch("ana", { type: "kick", playerId: "ana" })).toEqual({ ok: false, error: "not_in_room" });
    expect(ctl.dispatch("ana", { type: "set_target", target: 10 }).ok).toBe(true);
    expect(ctl.state.target).toBe(10);
    expect(ctl.dispatch("ana", { type: "set_target", target: 99 })).toEqual({ ok: false, error: "bad_target" });
    expect(ctl.dispatch("ana", { type: "swap_seats", a: "ana", b: "bob" }).ok).toBe(true);
    expect(ctl.state.players.map((p) => p.id)).toEqual(["bob", "ana"]);
    ctl.dispatch("ana", { type: "kick", playerId: "bob" });
    expect(kicked).toEqual(["bob"]);
    expect(ctl.dispatch("ana", { type: "start" })).toEqual({ ok: false, error: "not_enough_players" });
  });

  it("host adiciona/remove bot e muda o nível; no máximo 4 na mesa", () => {
    const { ctl } = setup();
    ctl.dispatch("ana", { type: "join", name: "Ana" });
    for (let i = 0; i < 3; i++) ctl.dispatch("ana", { type: "add_bot", level: "easy" });
    expect(ctl.dispatch("ana", { type: "add_bot", level: "easy" })).toEqual({ ok: false, error: "room_full" });
    ctl.dispatch("ana", { type: "set_bot_level", botId: "bot:1", level: "hard" });
    expect(ctl.state.players[1].bot).toBe("hard");
    ctl.dispatch("ana", { type: "remove_bot", botId: "bot:1" });
    expect(ctl.state.players).toHaveLength(3);
    expect(ctl.dispatch("ana", { type: "remove_bot", botId: "ana" })).toEqual({ ok: false, error: "not_a_bot" });
  });
});

describe("mensagens de jogo", () => {
  it("valida pedra e lado antes de chegar nas regras; mensagem desconhecida é recusada; emoji não muda nada", () => {
    const { ctl, changes } = setup();
    load(ctl, game({ hands: { a: [T(3, 5)], b: [T(0, 0), T(1, 1)] }, chain: [[6, 3]], boneyard: [] }));
    const before = changes.length;
    expect(ctl.dispatch("a", { type: "play", tile: 1.5 })).toEqual({ ok: false, error: "not_in_hand" });
    expect(ctl.dispatch("a", { type: "play", tile: T(3, 5), side: "up" as never })).toEqual({ ok: false, error: "bad_side" });
    expect(ctl.dispatch("a", { type: "bogus" } as never)).toEqual({ ok: false, error: "unknown_message" });
    expect(ctl.dispatch("b", { type: "draw" })).toEqual({ ok: false, error: "not_your_turn" });
    expect(ctl.dispatch("a", { type: "emoji", emoji: "😂" }).ok).toBe(true);
    expect(changes.length).toBe(before);
  });
});

describe("o que acontece sozinho", () => {
  it("o bot joga depois do tempo de 'pensar'", () => {
    const { ctl, clock } = setup(5);
    load(ctl, game({ hands: { a: [T(3, 5), T(0, 0)], b: [T(1, 3), T(2, 2), T(4, 4)] }, chain: [[6, 3]], turn: 1, boneyard: [] }), { b: "hard" });
    const seq = ctl.state.eventSeq;
    clock.advance(TIMING.BOT_THINK_MIN_MS - 1);
    expect(ctl.state.eventSeq).toBe(seq); // still thinking
    clock.advance(TIMING.BOT_THINK_MAX_MS);
    expect(ctl.state.events[0]).toMatchObject({ t: "play", p: "b", tile: T(1, 3) });
  });

  it("o humano da vez (com jogada) espera: nada acontece sem ele, por mais tempo que passe", () => {
    const { ctl, clock } = setup(5);
    load(ctl, game({ hands: { a: [T(3, 5), T(0, 0)], b: [T(1, 3)] }, chain: [[6, 3]], boneyard: [] }));
    const seq = ctl.state.eventSeq;
    clock.advance(10 * 60_000);
    expect(ctl.state.eventSeq).toBe(seq);
    expect(clock.pending()).toBe(0);
  });

  it("o humano que pode comprar também espera (o botão Comprar é dele)", () => {
    const { ctl, clock } = setup(5);
    load(ctl, game({ hands: { a: [T(0, 1)], b: [T(2, 2)] }, chain: [[6, 6]], boneyard: [T(0, 0), T(6, 5)] }));
    clock.advance(60_000);
    expect(ctl.state.events).toEqual([]);
    expect(ctl.dispatch("a", { type: "draw" }).ok).toBe(true);
    expect(ctl.state.events).toEqual([{ t: "draw", p: "a", n: 1 }]);
  });

  it("travado (nada encaixa, nada pra comprar): o servidor passa pela pessoa depois da pausa visível", () => {
    const { ctl, clock } = setup(5);
    load(ctl, game({ hands: { a: [T(0, 1), T(0, 2)], b: [T(3, 5), T(1, 1)] }, chain: [[6, 3]], boneyard: [] }));
    clock.advance(TIMING.PASS_MS - 10);
    expect(ctl.state.turn).toBe(0);
    clock.advance(20);
    expect(ctl.state.events).toEqual([{ t: "pass", p: "a" }]);
    expect(ctl.state.turn).toBe(1);
  });

  it("acabou a mão: mostra as mãos por HAND_END_MS e começa a próxima com quem ganhou", () => {
    const { ctl, clock } = setup(5);
    load(ctl, game({ hands: { a: [T(3, 5)], b: [T(0, 0), T(1, 1)] }, chain: [[6, 3]], boneyard: [] }));
    ctl.dispatch("a", { type: "play", tile: T(3, 5) });
    expect(ctl.state.phase).toBe("hand_over");
    clock.advance(TIMING.PLAY_SETTLE_MS + TIMING.HAND_END_MS - 10);
    expect(ctl.state.phase).toBe("hand_over");
    clock.advance(20);
    expect(ctl.state.phase).toBe("playing");
    expect(ctl.state.turn).toBe(0);
    expect(ctl.state.events[0]).toMatchObject({ t: "deal", p: "a", reason: "winner" });
  });

  it("partida só de bots/ausentes vai até o fim com o relógio manual", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { ctl, clock } = setup(seed);
      ctl.dispatch("ana", { type: "join", name: "Ana" });
      for (let i = 0; i < 1 + (seed % 3); i++) ctl.dispatch("ana", { type: "add_bot", level: "medium" });
      ctl.dispatch("ana", { type: "set_target", target: 3 });
      ctl.dispatch("ana", { type: "start" });
      ctl.setConnected("ana", false); // nobody human: the server plays for everyone
      expect(clock.runAll(100_000)).toBe(true);
      expect(ctl.state.phase).toBe("game_over");
      expect(ctl.state.standings![0].sidePoints).toBeGreaterThanOrEqual(3);
    }
  });

  it("speed divide as esperas (teste ponta a ponta)", () => {
    const { ctl, clock } = setup(5, 10);
    load(ctl, game({ hands: { a: [T(0, 1), T(0, 2)], b: [T(3, 5), T(1, 1)] }, chain: [[6, 3]], boneyard: [] }));
    clock.advance(TIMING.PASS_MS / 10 + 1);
    expect(ctl.state.turn).toBe(1);
  });
});

describe("humano desconectado e sala vazia", () => {
  it("só depois de DISCONNECTED_MS um bot joga por ele", () => {
    const { ctl, clock } = setup(4);
    load(ctl, game({ hands: { a: [T(3, 5), T(0, 0)], b: [T(1, 1)] }, chain: [[6, 3]], boneyard: [] }));
    ctl.setConnected("a", false);
    const seq = ctl.state.eventSeq;
    clock.advance(TIMING.DISCONNECTED_MS - 100);
    expect(ctl.state.eventSeq).toBe(seq);
    clock.advance(200);
    expect(ctl.state.events[0]).toMatchObject({ t: "play", p: "a", tile: T(3, 5) });
  });

  it("pausa: nada acontece; despausar devolve a espera INTEIRA da vez (nunca uma já vencida)", () => {
    const { ctl, clock } = setup(3);
    load(ctl, game({ hands: { a: [T(0, 1), T(0, 2)], b: [T(3, 5), T(1, 1)] }, chain: [[6, 3]], boneyard: [] }));
    clock.advance(TIMING.PASS_MS - 100); // almost passing...
    ctl.setPaused(true); // ...and the room went empty
    clock.advance(10 * 60_000);
    expect(ctl.state.turn).toBe(0);
    ctl.setPaused(false);
    clock.advance(TIMING.PASS_MS - 100); // the old leftover would have fired by now
    expect(ctl.state.turn).toBe(0);
    clock.advance(200);
    expect(ctl.state.turn).toBe(1);
  });

  it("revelação do fim da mão também recomeça inteira depois da pausa", () => {
    const { ctl, clock } = setup(3);
    load(ctl, game({ hands: { a: [T(3, 5)], b: [T(0, 0), T(1, 1)] }, chain: [[6, 3]], boneyard: [] }));
    ctl.dispatch("a", { type: "play", tile: T(3, 5) });
    clock.advance(TIMING.HAND_END_MS);
    ctl.setPaused(true);
    clock.advance(60_000);
    ctl.setPaused(false);
    clock.advance(TIMING.HAND_END_MS - 100);
    expect(ctl.state.phase).toBe("hand_over");
    clock.advance(200);
    expect(ctl.state.phase).toBe("playing");
  });
});

describe("nextAutoAction / settleMs", () => {
  it("humano conectado com jogada: nada; bot: jogada com atraso; travado: passe; fim de mão: próxima mão", () => {
    const base = game({ hands: { a: [T(3, 5)], b: [T(0, 0)] }, chain: [[6, 3]], boneyard: [] });
    expect(nextAutoAction(base, mulberry32(1))).toBeNull();
    const bot = { ...base, players: base.players.map((p) => (p.id === "a" ? { ...p, bot: "hard" as const } : p)) };
    const a = nextAutoAction(bot, mulberry32(1))!;
    expect(a.actorId).toBe("a");
    expect(a.delayMs).toBeGreaterThanOrEqual(TIMING.BOT_THINK_MIN_MS);
    expect(a.delayMs).toBeLessThanOrEqual(TIMING.BOT_THINK_MAX_MS);
    expect(nextAutoAction({ ...base, turn: 1 }, mulberry32(1))).toEqual({ delayMs: TIMING.PASS_MS, actorId: "b", message: { type: "pass" } });
    expect(nextAutoAction({ ...base, phase: "hand_over" }, mulberry32(1))!.message).toEqual({ type: "next_hand" });
    expect(nextAutoAction({ ...base, phase: "lobby" }, mulberry32(1))).toBeNull();
    expect(nextAutoAction({ ...base, phase: "game_over" }, mulberry32(1))).toBeNull();
  });

  it("tempo de animação: jogada, compra (por pedra) e distribuição", () => {
    expect(settleMs([])).toBe(0);
    expect(settleMs([{ t: "play", p: "a", tile: 0, side: "left" }])).toBe(TIMING.PLAY_SETTLE_MS);
    expect(settleMs([{ t: "draw", p: "a", n: 3 }])).toBe(3 * TIMING.DRAW_SETTLE_MS);
    expect(settleMs([{ t: "deal", hand: 1, p: "a", reason: "six" }])).toBe(TIMING.INTRO_MS);
  });
});

describe("revanche e saída", () => {
  it("revanche só depois do fim, por quem jogou; sair no lobby tira da sala", () => {
    const { ctl } = setup(1);
    ctl.dispatch("ana", { type: "join", name: "Ana" });
    ctl.dispatch("ana", { type: "add_bot", level: "easy" });
    ctl.dispatch("ana", { type: "start" });
    expect(ctl.dispatch("ana", { type: "rematch" })).toEqual({ ok: false, error: "not_game_over" });
    ctl.state = { ...ctl.state, phase: "game_over" };
    expect(ctl.dispatch("zed", { type: "rematch" })).toEqual({ ok: false, error: "not_game_over" });
    expect(must(ctl.dispatch("ana", { type: "rematch" })).state.phase).toBe("lobby");
    ctl.dispatch("ana", { type: "leave" });
    expect(ctl.state.players.map((p) => p.id)).toEqual(["bot:1"]);
  });
});
