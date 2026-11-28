import { describe, expect, it } from "vitest";
import { manualClock, mulberry32 } from "@/lib/testing/clock";
import { AdedonhaController, nextAutoAction } from "./controller";
import { AdedonhaState, createLobby } from "./engine";
import { reviewing, writing } from "./testKit";
import { TIMING, writingMs } from "./timing";

function setup(seed = 1) {
  const clock = manualClock();
  const changes: AdedonhaState[] = [];
  const kicked: string[] = [];
  const ctl = new AdedonhaController(createLobby(), {
    rng: mulberry32(seed),
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onChange: (s) => changes.push(s),
    onKick: (id) => kicked.push(id),
  });
  return { ctl, clock, changes, kicked };
}

/** Room with `names` (the 1st is the host), started: in the draw of round 1. */
function started(names = ["ana", "bia", "caio"], rounds = 3, seconds = 60) {
  const kit = setup();
  for (const n of names) kit.ctl.dispatch(n, { type: "join", name: n.toUpperCase() });
  kit.ctl.dispatch(names[0], { type: "set_rounds", rounds });
  kit.ctl.dispatch(names[0], { type: "set_seconds", seconds });
  kit.ctl.dispatch(names[0], { type: "start" });
  return kit;
}

/** Same as `started`, already writing. */
function writingRoom(names?: string[], rounds?: number, seconds = 60) {
  const kit = started(names, rounds, seconds);
  kit.clock.advance(TIMING.DRAW_MS);
  return kit;
}

/** Fills every field of `who` with something (right letter or not, doesn't matter for STOP). */
function fillAll(ctl: AdedonhaController, who: string) {
  const answers = Object.fromEntries(ctl.state.categories.map((c) => [c.id, `${ctl.state.round!.letter}xx`]));
  return ctl.dispatch(who, { type: "answers", round: ctl.state.roundNo, answers });
}

describe("permissões do lobby", () => {
  it("só o host mexe nas configurações, expulsa e começa", () => {
    const { ctl, kicked } = setup();
    ctl.dispatch("ana", { type: "join", name: "Ana" });
    ctl.dispatch("bia", { type: "join", name: "Bia" });
    const notHost = { ok: false, error: "not_host" };
    expect(ctl.dispatch("bia", { type: "toggle_category", id: "mse" })).toEqual(notHost);
    expect(ctl.dispatch("bia", { type: "add_category", label: "Banda" })).toEqual(notHost);
    expect(ctl.dispatch("bia", { type: "remove_category", id: "custom1" })).toEqual(notHost);
    expect(ctl.dispatch("bia", { type: "set_rounds", rounds: 3 })).toEqual(notHost);
    expect(ctl.dispatch("bia", { type: "set_seconds", seconds: 60 })).toEqual(notHost);
    expect(ctl.dispatch("bia", { type: "set_hard_letters", on: true })).toEqual(notHost);
    expect(ctl.dispatch("bia", { type: "start" })).toEqual(notHost);
    expect(ctl.dispatch("bia", { type: "kick", playerId: "ana" })).toEqual(notHost);
    expect(ctl.dispatch("ana", { type: "toggle_category", id: "mse" }).ok).toBe(true);
    expect(ctl.dispatch("ana", { type: "add_category", label: "Banda" }).ok).toBe(true);
    expect(ctl.dispatch("ana", { type: "set_hard_letters", on: true }).ok).toBe(true);
    expect(ctl.state.settings.selected).toContain("mse");
    expect(ctl.state.settings.hardLetters).toBe(true);
    expect(ctl.dispatch("ana", { type: "add_category", label: 42 as never })).toEqual({ ok: false, error: "bad_category" });
    ctl.dispatch("ana", { type: "kick", playerId: "bia" });
    expect(kicked).toEqual(["bia"]);
    expect(ctl.dispatch("ana", { type: "start" })).toEqual({ ok: false, error: "not_enough_players" });
  });

  it("sala de 10: a 11ª pessoa é recusada", () => {
    const { ctl } = setup();
    for (let i = 0; i < 10; i++) expect(ctl.dispatch(`p${i}`, { type: "join", name: `P${i}` }).ok).toBe(true);
    expect(ctl.dispatch("p10", { type: "join", name: "P10" })).toEqual({ ok: false, error: "room_full" });
  });

  it("começar: sorteio, depois a letra e o tempo de escrever", () => {
    const { ctl, clock } = started();
    expect(ctl.state.phase).toBe("drawing");
    clock.advance(TIMING.DRAW_MS - 1);
    expect(ctl.state.phase).toBe("drawing");
    clock.advance(1);
    expect(ctl.state.phase).toBe("writing");
    expect(ctl.state.deadline).toBe(clock.now() + writingMs(60));
  });
});

describe("respostas e STOP", () => {
  it("resposta repetida igual não manda estado novo pra ninguém", () => {
    const { ctl, changes } = writingRoom();
    ctl.dispatch("bia", { type: "answers", round: 1, answers: { nome: "Xis" } });
    const n = changes.length;
    expect(ctl.dispatch("bia", { type: "answers", round: 1, answers: { nome: "Xis" } }).ok).toBe(true);
    expect(changes).toHaveLength(n);
  });

  it("STOP só com tudo preenchido; depois do STOP, a graça aceita respostas atrasadas e a conferência não", () => {
    const { ctl, clock } = writingRoom();
    expect(ctl.dispatch("ana", { type: "stop", round: 1 })).toEqual({ ok: false, error: "not_all_filled" });
    fillAll(ctl, "ana");
    expect(ctl.dispatch("ana", { type: "stop", round: 1 }).ok).toBe(true);
    expect(ctl.state.phase).toBe("stopping");
    // the (debounced) answer that was already on its way still gets in
    clock.advance(TIMING.GRACE_MS - 100);
    expect(ctl.dispatch("bia", { type: "answers", round: 1, answers: { nome: "Atrasada" } }).ok).toBe(true);
    expect(ctl.state.round!.answers.bia.nome).toBe("Atrasada");
    clock.advance(100);
    expect(ctl.state.phase).toBe("review");
    expect(ctl.dispatch("caio", { type: "answers", round: 1, answers: { nome: "Tarde demais" } })).toEqual({ ok: false, error: "answers_locked" });
    expect(ctl.state.round!.answers.caio).toBeUndefined();
  });

  it("o tempo acaba: tempo de graça e depois a conferência", () => {
    const { ctl, clock } = writingRoom();
    clock.advance(writingMs(60) - 1);
    expect(ctl.state.phase).toBe("writing");
    clock.advance(1);
    expect(ctl.state.phase).toBe("stopping");
    expect(ctl.state.round!.stopReason).toBe("time");
    expect(ctl.dispatch("ana", { type: "answers", round: 1, answers: { cor: "Vale ainda" } }).ok).toBe(true);
    clock.advance(TIMING.GRACE_MS);
    expect(ctl.state.phase).toBe("review");
    expect(ctl.state.round!.answers.ana.cor).toBe("Vale ainda");
  });

  it("mensagem da rodada anterior é recusada", () => {
    const { ctl } = writingRoom();
    expect(ctl.dispatch("ana", { type: "answers", round: 0, answers: { nome: "x" } })).toEqual({ ok: false, error: "stale_round" });
    expect(ctl.dispatch("ana", { type: "answers", round: "1" as never, answers: { nome: "x" } })).toEqual({ ok: false, error: "stale_round" });
    expect(ctl.dispatch("ana", { type: "bogus" } as never)).toEqual({ ok: false, error: "unknown_message" });
  });
});

describe("conferência", () => {
  function inReview(names?: string[]) {
    const kit = writingRoom(names);
    kit.clock.advance(writingMs(60) + TIMING.GRACE_MS);
    expect(kit.ctl.state.phase).toBe("review");
    return kit;
  }

  it("o tempo da conferência acaba sozinho (90 s) e mostra o resultado; depois vem a próxima letra", () => {
    const { ctl, clock } = inReview();
    clock.advance(TIMING.REVIEW_MS - 1);
    expect(ctl.state.phase).toBe("review");
    clock.advance(1);
    expect(ctl.state.phase).toBe("results");
    clock.advance(TIMING.RESULTS_MS);
    expect(ctl.state.phase).toBe("drawing");
    expect(ctl.state.roundNo).toBe(2);
  });

  it("todo mundo pronto: acaba logo (sem esperar os 90 s); quem caiu não segura", () => {
    const { ctl, clock } = inReview();
    ctl.dispatch("ana", { type: "ready", round: 1, ready: true });
    ctl.dispatch("bia", { type: "ready", round: 1, ready: true });
    clock.advance(5000);
    expect(ctl.state.phase).toBe("review");
    ctl.setConnected("caio", false);
    clock.advance(TIMING.READY_SETTLE_MS);
    expect(ctl.state.phase).toBe("results");
  });

  it("desmarcar o pronto a tempo cancela o fim", () => {
    const { ctl, clock } = inReview(["ana", "bia"]);
    ctl.dispatch("ana", { type: "ready", round: 1, ready: true });
    ctl.dispatch("bia", { type: "ready", round: 1, ready: true });
    ctl.dispatch("bia", { type: "ready", round: 1, ready: false });
    clock.advance(TIMING.READY_SETTLE_MS * 3);
    expect(ctl.state.phase).toBe("review");
  });

  it("o host encerra quando quiser; os outros não", () => {
    const { ctl } = inReview();
    expect(ctl.dispatch("bia", { type: "end_review", round: 1 })).toEqual({ ok: false, error: "not_host" });
    expect(ctl.dispatch("ana", { type: "end_review", round: 2 })).toEqual({ ok: false, error: "stale_round" });
    expect(ctl.dispatch("ana", { type: "end_review", round: 1 }).ok).toBe(true);
    expect(ctl.state.phase).toBe("results");
  });

  it("marcar não vale pelo controlador", () => {
    const { ctl } = setup();
    ctl.state = reviewing({ players: ["ana", "bia", "caio"], letter: "L", answers: { ana: { nome: "Lana" } } });
    expect(ctl.dispatch("bia", { type: "flag", round: 1, playerId: "ana", categoryId: "nome", on: true }).ok).toBe(true);
    expect(ctl.dispatch("bia", { type: "flag", round: 1, playerId: 3, categoryId: "nome", on: true } as never)).toEqual({ ok: false, error: "bad_flag" });
    expect(ctl.state.round!.flags.ana.nome).toEqual(["bia"]);
  });

  it("depois da última rodada o jogo acaba sozinho; revanche só de quem estava na mesa", () => {
    const { ctl, clock } = started(["ana", "bia"], 3);
    expect(clock.runAll(1000)).toBe(true);
    expect(ctl.state.phase).toBe("game_over");
    expect(ctl.state.results).toHaveLength(3);
    expect(ctl.dispatch("intruso", { type: "rematch" })).toEqual({ ok: false, error: "not_game_over" });
    expect(ctl.dispatch("bia", { type: "rematch" }).ok).toBe(true);
    expect(ctl.state.phase).toBe("lobby");
  });

  it("sala que acabou e ficou vazia recomeça no lobby pra quem chega depois", () => {
    const { ctl, clock } = started(["ana", "bia"], 3);
    clock.runAll(1000);
    ctl.setConnected("ana", false);
    ctl.setConnected("bia", false);
    expect(ctl.dispatch("novo", { type: "join", name: "Novo" }).ok).toBe(true);
    expect(ctl.state.phase).toBe("lobby");
    expect(ctl.state.players.map((p) => p.id)).toEqual(["novo"]);
  });
});

describe("pausa (sala vazia)", () => {
  it("pausado nada anda; ao voltar a fase de escrever recomeça com o tempo inteiro", () => {
    const { ctl, clock } = writingRoom();
    clock.advance(50_000);
    ctl.setPaused(true);
    clock.advance(10 * writingMs(60));
    expect(ctl.state.phase).toBe("writing");
    ctl.setPaused(false);
    expect(ctl.state.deadline).toBe(clock.now() + writingMs(60));
    clock.advance(writingMs(60) - 1000);
    expect(ctl.state.phase).toBe("writing");
    clock.advance(1000);
    expect(ctl.state.phase).toBe("stopping");
  });

  it("a conferência também ganha os 90 s de novo", () => {
    const { ctl, clock } = writingRoom();
    clock.advance(writingMs(60) + TIMING.GRACE_MS + 80_000);
    expect(ctl.state.phase).toBe("review");
    ctl.setPaused(true);
    clock.advance(10 * TIMING.REVIEW_MS);
    ctl.setPaused(false);
    expect(ctl.state.phase).toBe("review");
    expect(ctl.state.deadline).toBe(clock.now() + TIMING.REVIEW_MS);
  });
});

describe("nextAutoAction", () => {
  it("lobby e fim de jogo não têm ação automática; cada fase espera o próprio prazo", () => {
    expect(nextAutoAction(createLobby(), 0)).toBeNull();
    const w = writing({ now: 1000 });
    expect(nextAutoAction(w, 1000)).toEqual({ delayMs: writingMs(120), message: { type: "time_up" } });
    expect(nextAutoAction(w, 1000 + writingMs(120) + 5)!.delayMs).toBe(0);
    const r = reviewing({ now: 0 });
    expect(nextAutoAction(r, 0)).toEqual({ delayMs: TIMING.REVIEW_MS, message: { type: "finish_review" } });
    const allReady = { ...r, round: { ...r.round!, ready: r.players.map((p) => p.id) } };
    expect(nextAutoAction(allReady, 0)).toEqual({ delayMs: TIMING.READY_SETTLE_MS, message: { type: "finish_review" } });
    expect(nextAutoAction({ ...r, phase: "game_over" }, 0)).toBeNull();
  });
});

describe("velocidade (teste ponta a ponta)", () => {
  it("ADEDONHA_SPEED divide as esperas de verdade", () => {
    const clock = manualClock();
    const ctl = new AdedonhaController(createLobby(), { rng: mulberry32(1), now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, speed: 8 });
    ctl.dispatch("ana", { type: "join", name: "Ana" });
    ctl.dispatch("bia", { type: "join", name: "Bia" });
    ctl.dispatch("ana", { type: "start" });
    clock.advance(TIMING.DRAW_MS / 8);
    expect(ctl.state.phase).toBe("writing");
    clock.advance(writingMs(120) / 8);
    expect(ctl.state.phase).toBe("stopping");
  });

  it("a janela de tolerância depois do STOP NÃO acelera: é tempo de rede, não de jogo", () => {
    const clock = manualClock();
    const ctl = new AdedonhaController(createLobby(), { rng: mulberry32(1), now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, speed: 8 });
    ctl.dispatch("ana", { type: "join", name: "Ana" });
    ctl.dispatch("bia", { type: "join", name: "Bia" });
    ctl.dispatch("ana", { type: "start" });
    clock.advance(TIMING.DRAW_MS / 8);
    clock.advance(writingMs(120) / 8);
    expect(ctl.state.phase).toBe("stopping");
    const first = ctl.state.categories[0].id;
    clock.advance(TIMING.GRACE_MS / 8 + 200); // past the sped-up window, still inside the real one
    expect(ctl.dispatch("bia", { type: "answers", round: ctl.state.roundNo, answers: { [first]: "Bia" } }).ok).toBe(true);
    clock.advance(TIMING.GRACE_MS);
    expect(ctl.state.phase).toBe("review");
  });
});
