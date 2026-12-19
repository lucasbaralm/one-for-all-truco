import { describe, expect, it } from "vitest";
import { manualClock, mulberry32 } from "@/lib/testing/clock";
import { CaraController } from "./controller";
import { BOT_ID, CaraState, createLobby } from "./engine";
import { TIMING } from "./timing";

function setup(seed = 1, speed = 1) {
  const clock = manualClock();
  const changes: CaraState[] = [];
  const kicked: string[] = [];
  const ctl = new CaraController(createLobby(), {
    rng: mulberry32(seed),
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onChange: (s) => changes.push(s),
    onKick: (id) => kicked.push(id),
    speed,
  });
  return { ctl, clock, changes, kicked };
}

function started(bestOf = 3) {
  const kit = setup();
  kit.ctl.dispatch("ana", { type: "join", name: "Ana" });
  kit.ctl.dispatch("bia", { type: "join", name: "Bia" });
  kit.ctl.dispatch("ana", { type: "set_best_of", bestOf });
  kit.ctl.dispatch("ana", { type: "start" });
  return kit;
}

const other = (id: string) => (id === "ana" ? "bia" : "ana");

describe("permissões", () => {
  it("só o host muda baralho e melhor de N, expulsa e começa", () => {
    const { ctl, kicked } = setup();
    ctl.dispatch("ana", { type: "join", name: "Ana" });
    ctl.dispatch("bia", { type: "join", name: "Bia" });
    expect(ctl.dispatch("bia", { type: "set_deck", deck: "anime" })).toEqual({ ok: false, error: "not_host" });
    expect(ctl.dispatch("bia", { type: "set_best_of", bestOf: 5 })).toEqual({ ok: false, error: "not_host" });
    expect(ctl.dispatch("bia", { type: "set_guess_mode", guessMode: "free" })).toEqual({ ok: false, error: "not_host" });
    expect(ctl.dispatch("ana", { type: "set_guess_mode", guessMode: "free" }).ok).toBe(true);
    expect(ctl.state.guessMode).toBe("free");
    expect(ctl.dispatch("bia", { type: "set_yes_again", yesAgain: true })).toEqual({ ok: false, error: "not_host" });
    expect(ctl.dispatch("ana", { type: "set_yes_again", yesAgain: true }).ok).toBe(true);
    expect(ctl.state.yesAgain).toBe(true);
    expect(ctl.dispatch("bia", { type: "start" })).toEqual({ ok: false, error: "not_host" });
    expect(ctl.dispatch("ana", { type: "set_deck", deck: "anime" }).ok).toBe(true);
    expect(ctl.state.deck).toBe("anime");
    expect(ctl.dispatch("ana", { type: "kick", playerId: "bia" }).ok).toBe(true);
    expect(kicked).toEqual(["bia"]);
    expect(ctl.dispatch("ana", { type: "start" })).toEqual({ ok: false, error: "not_enough_players" });
  });

  it("mensagem desconhecida é recusada", () => {
    const { ctl } = setup();
    expect(ctl.dispatch("ana", { type: "hack" } as never)).toEqual({ ok: false, error: "unknown_message" });
  });

  it("virar uma carta que já estava virada não manda o estado de novo", () => {
    const { ctl, changes } = started();
    const card = ctl.state.round!.board[0];
    ctl.dispatch("ana", { type: "flip", characterId: card, down: true });
    const n = changes.length;
    expect(ctl.dispatch("ana", { type: "flip", characterId: card, down: true }).ok).toBe(true);
    expect(changes.length).toBe(n);
  });
});

describe("robô de teste", () => {
  it("só o host chama o robô; ele joga sozinho uma partida inteira contra uma pessoa", () => {
    const { ctl, clock } = setup(21);
    ctl.dispatch("ana", { type: "join", name: "Ana" });
    expect(ctl.dispatch("zed", { type: "add_bot" })).toEqual({ ok: false, error: "not_host" });
    expect(ctl.dispatch("ana", { type: "add_bot" }).ok).toBe(true);
    ctl.dispatch("ana", { type: "set_best_of", bestOf: 3 });
    expect(ctl.dispatch("ana", { type: "start" }).ok).toBe(true);
    let botMoves = 0;
    for (let step = 0; step < 400 && ctl.state.phase !== "game_over"; step++) {
      const s = ctl.state;
      if (s.phase === "playing" && s.turnId === "ana") {
        // Ana asks twice per round, then guesses at random too
        const mine = s.round!.questions.filter((q) => q.by === "ana").length;
        if (s.step === "answer") ctl.dispatch("ana", { type: "answer", answer: "no" });
        else if (mine < 2) {
          ctl.dispatch("ana", { type: "ask", text: "É azul?" });
          // the bot never answers faster than its think time
          const seq = ctl.state.eventSeq;
          clock.advance(TIMING.BOT_THINK_MIN_MS - 1);
          expect(ctl.state.eventSeq).toBe(seq);
        } else ctl.dispatch("ana", { type: "guess", characterId: s.round!.board[step % 30] });
        continue;
      }
      if (s.phase === "playing") {
        // the bot's turn: it moves within its think time
        clock.advance(TIMING.BOT_THINK_MAX_MS);
        expect(ctl.state.eventSeq).toBeGreaterThan(s.eventSeq);
        botMoves++;
      } else clock.advance(TIMING.ROUND_END_MS);
    }
    expect(ctl.state.phase).toBe("game_over");
    expect(botMoves).toBeGreaterThan(2);
    expect(ctl.state.players.find((p) => p.id === BOT_ID)!.connected).toBe(true);
  });

  it("com 'Sim repete a vez', o robô que ouve Sim pergunta de novo sozinho", () => {
    const { ctl, clock } = setup(6);
    ctl.dispatch("ana", { type: "join", name: "Ana" });
    ctl.dispatch("ana", { type: "add_bot" });
    ctl.dispatch("ana", { type: "set_yes_again", yesAgain: true });
    ctl.dispatch("ana", { type: "start" });
    if (ctl.state.turnId === "ana") {
      ctl.dispatch("ana", { type: "ask", text: "É azul?" });
      clock.advance(TIMING.BOT_THINK_MAX_MS);
      if (ctl.state.turnId === "ana") ctl.dispatch("ana", { type: "guess", characterId: ctl.state.round!.board.find((c) => c !== ctl.state.round!.secrets.ana)! });
    }
    // the robot's turn: it asks, Ana says yes, it asks again on its own
    for (let i = 0; i < 5 && ctl.state.phase === "playing"; i++) {
      if (ctl.state.turnId !== BOT_ID) break;
      clock.advance(TIMING.BOT_THINK_MAX_MS);
      const s = ctl.state;
      if (s.phase !== "playing" || s.step !== "answer") break;
      const before = s.round!.questions.length;
      ctl.dispatch("ana", { type: "answer", answer: "yes" });
      expect(ctl.state).toMatchObject({ turnId: BOT_ID, step: "ask" });
      clock.advance(TIMING.BOT_THINK_MAX_MS);
      expect(ctl.state.round?.questions.length ?? before + 1).toBeGreaterThan(before);
    }
  });

  it("revanche contra o robô: ele continua na sala", () => {
    const { ctl, clock } = setup(4);
    ctl.dispatch("ana", { type: "join", name: "Ana" });
    ctl.dispatch("ana", { type: "add_bot" });
    ctl.dispatch("ana", { type: "set_best_of", bestOf: 1 });
    ctl.dispatch("ana", { type: "start" });
    for (let i = 0; i < 50 && ctl.state.phase === "playing"; i++) {
      if (ctl.state.turnId === "ana" && ctl.state.step === "ask") ctl.dispatch("ana", { type: "guess", characterId: ctl.state.round!.board[0] });
      else clock.advance(TIMING.BOT_THINK_MAX_MS);
      if (ctl.state.turnId === "ana" && ctl.state.step === "answer") ctl.dispatch("ana", { type: "answer", answer: "yes" });
    }
    clock.advance(TIMING.ROUND_END_MS);
    expect(ctl.state.phase).toBe("game_over");
    ctl.dispatch("ana", { type: "rematch" });
    expect(ctl.state.phase).toBe("lobby");
    expect(ctl.state.players.map((p) => p.id)).toEqual(["ana", BOT_ID]);
  });
});

describe("o que acontece sozinho", () => {
  it("depois do resultado a próxima rodada começa sozinha; 'Próxima' dos dois adianta", () => {
    const { ctl, clock } = started();
    const a = ctl.state.turnId!;
    ctl.dispatch(a, { type: "guess", characterId: ctl.state.round!.secrets[other(a)] });
    expect(ctl.state.phase).toBe("round_end");
    clock.advance(TIMING.ROUND_END_MS - 1);
    expect(ctl.state.phase).toBe("round_end");
    clock.advance(1);
    expect(ctl.state).toMatchObject({ phase: "playing", roundNo: 2 });

    const b = ctl.state.turnId!;
    ctl.dispatch(b, { type: "guess", characterId: ctl.state.round!.secrets[other(b)] });
    ctl.dispatch("ana", { type: "ready" });
    ctl.dispatch("bia", { type: "ready" });
    expect(ctl.state.roundNo).toBe(3);
  });

  it("partida decidida: o resultado fica na tela e depois vira fim de jogo", () => {
    const { ctl, clock } = started(1);
    const a = ctl.state.turnId!;
    ctl.dispatch(a, { type: "guess", characterId: ctl.state.round!.secrets[other(a)] });
    clock.advance(TIMING.ROUND_END_MS);
    expect(ctl.state).toMatchObject({ phase: "game_over", winnerId: a });
    expect(clock.pending()).toBe(0);
  });

  it("sala vazia pausa: nada avança; quem volta encontra a pausa inteira e uma janela nova de W.O.", () => {
    const { ctl, clock } = started();
    ctl.setConnected("bia", false);
    clock.advance(TIMING.WALKOVER_MS * 3);
    expect(ctl.dispatch("ana", { type: "claim_walkover" }).ok).toBe(true);

    const kit = started();
    kit.ctl.setConnected("bia", false);
    kit.ctl.setPaused(true);
    kit.clock.advance(TIMING.WALKOVER_MS * 3);
    kit.ctl.setPaused(false);
    expect(kit.ctl.dispatch("ana", { type: "claim_walkover" })).toEqual({ ok: false, error: "cannot_claim" });
    kit.clock.advance(TIMING.WALKOVER_MS);
    expect(kit.ctl.dispatch("ana", { type: "claim_walkover" }).ok).toBe(true);
  });

  it("com speed > 1 o relógio do jogo corre mais rápido (só nos testes de ponta a ponta)", () => {
    const kit = setup(1, 8);
    kit.ctl.dispatch("ana", { type: "join", name: "Ana" });
    kit.ctl.dispatch("bia", { type: "join", name: "Bia" });
    kit.ctl.dispatch("ana", { type: "start" });
    const a = kit.ctl.state.turnId!;
    kit.ctl.dispatch(a, { type: "guess", characterId: kit.ctl.state.round!.board[0] });
    kit.clock.advance(TIMING.ROUND_END_MS / 8);
    expect(kit.ctl.state.phase).toBe("playing");
  });

  it("revanche: só no fim de jogo e só quem jogou", () => {
    const { ctl, clock } = started(1);
    expect(ctl.dispatch("ana", { type: "rematch" })).toEqual({ ok: false, error: "not_game_over" });
    const a = ctl.state.turnId!;
    ctl.dispatch(a, { type: "guess", characterId: ctl.state.round!.board[0] });
    clock.advance(TIMING.ROUND_END_MS);
    expect(ctl.dispatch("zed", { type: "rematch" })).toEqual({ ok: false, error: "not_game_over" });
    expect(ctl.dispatch("bia", { type: "rematch" }).ok).toBe(true);
    expect(ctl.state.phase).toBe("lobby");
  });
});
