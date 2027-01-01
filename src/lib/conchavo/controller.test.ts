import { describe, expect, it } from "vitest";
import { manualClock, mulberry32 } from "@/lib/testing/clock";
import { MUST_SCANDAL } from "./cards";
import { ConchavoController, autoMove, settleMs } from "./controller";
import { ConchavoState, declare, playerOf, waitingFor } from "./engine";
import { card, ctx, good, table } from "./testing";
import { TIMING } from "./timing";

function room(state?: ConchavoState, speed = 1) {
  const clock = manualClock();
  const kicked: string[] = [];
  let commits = 0;
  const c = new ConchavoController(state, { rng: mulberry32(3), now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, speed, onKick: (id) => kicked.push(id), onChange: () => commits++ });
  return { c, clock, kicked, commits: () => commits };
}
const humans = (over: Partial<ConchavoState> = {}) =>
  table({ ana: { hand: [card("sanfoneiro"), card("boiadeiro")] }, bia: { hand: [card("fofoqueira"), card("delegada")] }, caio: { hand: [card("trambiqueiro"), card("benzedeira")] } }, { deadline: TIMING.ACTION_MS, ...over });

describe("permissões", () => {
  it("só o host mexe em bots, expulsa e inicia", () => {
    const { c, kicked } = room();
    c.dispatch("ana", { type: "join", name: "Ana" });
    c.dispatch("bia", { type: "join", name: "Bia" });
    for (const m of [{ type: "start" }, { type: "add_bot", level: "easy" }, { type: "kick", playerId: "ana" }, { type: "remove_bot", botId: "bot:1" }] as const) expect(c.dispatch("bia", m)).toEqual({ ok: false, error: "not_host" });
    expect(c.dispatch("ana", { type: "add_bot", level: "easy" }).ok).toBe(true);
    expect(c.dispatch("ana", { type: "set_bot_level", botId: "bot:1", level: "hard" }).ok).toBe(true);
    expect(c.dispatch("ana", { type: "remove_bot", botId: "bia" })).toEqual({ ok: false, error: "not_a_bot" });
    expect(c.dispatch("ana", { type: "kick", playerId: "ana" })).toEqual({ ok: false, error: "not_in_room" });
    expect(c.dispatch("ana", { type: "kick", playerId: "bia" }).ok).toBe(true);
    expect(kicked).toEqual(["bia"]);
    expect(c.dispatch("ana", { type: "start" }).ok).toBe(true);
    expect(c.dispatch("ana", { type: "rematch" })).toEqual({ ok: false, error: "not_game_over" });
    expect(c.dispatch("ana", { type: "xyz" } as never)).toEqual({ ok: false, error: "unknown_message" });
    expect(c.dispatch("ana", { type: "reply", step: 1, reply: null } as never)).toEqual({ ok: false, error: "bad_reply" });
  });

  it("sozinho não começa; quem chega numa sala que acabou e esvaziou começa do zero", () => {
    const { c } = room();
    c.dispatch("ana", { type: "join", name: "Ana" });
    expect(c.dispatch("ana", { type: "start" })).toEqual({ ok: false, error: "not_enough_players" });
    c.state = { ...humans(), phase: "game_over", players: humans().players.map((p) => ({ ...p, connected: false })) };
    c.dispatch("zeca", { type: "join", name: "Zeca" });
    expect([c.state.phase, c.state.players.map((p) => p.id), c.state.hostId]).toEqual(["lobby", ["zeca"], "zeca"]);
  });
});

describe("o tempo", () => {
  it("silêncio é deixar passar: no fim do prazo a ação acontece", () => {
    const { c, clock } = room(humans());
    c.dispatch("ana", { type: "act", action: "vaquinha" });
    clock.advance(TIMING.REACT_MS - 1);
    expect(c.state.step.k).toBe("react");
    clock.advance(1);
    expect(playerOf(c.state, "ana")!.coins).toBe(4);
    expect(c.state.turn).toBe("bia");
  });

  it("alguém deixar passar não mexe no relógio dos outros", () => {
    const { c, clock } = room(humans());
    c.dispatch("ana", { type: "act", action: "vaquinha" });
    clock.advance(10_000);
    c.dispatch("bia", { type: "reply", step: c.state.stepNo, reply: { answer: "pass" } });
    clock.advance(TIMING.REACT_MS - 10_000);
    expect(c.state.turn).toBe("bia");
  });

  it("não escolheu na vez: um bico; com 11 moedas, o escândalo", () => {
    const start = humans();
    const { c, clock } = room();
    c.state = { ...start, deadline: clock.now() + 1000 };
    c.setConnected("bia", false);
    clock.advance(1000);
    expect(playerOf(c.state, "ana")!.coins).toBe(3);
    const rich = humans();
    rich.players[0].coins = MUST_SCANDAL;
    expect(autoMove(rich, "ana", null, () => 0)).toEqual({ type: "act", action: "escandalo", target: "bia" });
    expect(autoMove(rich, "bia", null, () => 0)).toBeNull();
  });

  it("não escolheu quem sai, nem o resgate, nem a troca: o servidor resolve", () => {
    const s = humans();
    s.players[0].coins = 8;
    const lose = good(declare(s, "ana", "escandalo", "bia", ctx()));
    expect(autoMove(lose, "bia", null, () => 0)).toEqual({ type: "lose", card: card("fofoqueira") });
    expect(autoMove({ ...lose, step: { k: "ransom", who: "bia" } }, "bia", null, () => 0)).toEqual({ type: "ransom", pay: true });
    expect(autoMove({ ...lose, step: { k: "swap", who: "bia", drawn: 9 } }, "bia", null, () => 0)).toEqual({ type: "give_back", card: 9 });
  });

  it("quem caiu não segura a mesa: o servidor responde por ele em segundos", () => {
    const { c, clock } = room(humans());
    c.dispatch("ana", { type: "act", action: "vaquinha" });
    c.setConnected("bia", false);
    c.dispatch("caio", { type: "reply", step: c.state.stepNo, reply: { answer: "pass" } });
    clock.advance(TIMING.DISCONNECTED_MS);
    expect(c.state.turn).toBe("bia");
    // bia is still gone: a bico for them.
    clock.advance(TIMING.DISCONNECTED_MS);
    expect(playerOf(c.state, "bia")!.coins).toBe(3);
    expect(c.state.turn).toBe("caio");
  });

  it("sala vazia para tudo; quem volta ganha o tempo de novo", () => {
    const { c, clock } = room(humans());
    c.dispatch("ana", { type: "act", action: "vaquinha" });
    c.setPaused(true);
    clock.advance(300_000);
    expect(c.state.step.k).toBe("react");
    c.setPaused(false);
    expect(c.state.deadline).toBe(clock.now() + TIMING.REACT_MS);
    clock.advance(TIMING.REACT_MS);
    expect(c.state.turn).toBe("bia");
  });

  it("speed acelera o relógio do jogo", () => {
    const { c, clock } = room(humans(), 4);
    c.dispatch("ana", { type: "act", action: "vaquinha" });
    clock.advance(TIMING.REACT_MS / 4);
    expect(c.state.turn).toBe("bia");
  });
});

describe("os bots", () => {
  const withBots = () => {
    const s = humans();
    return { ...s, players: s.players.map((p) => (p.id === "ana" ? p : { ...p, bot: "medium" as const })) };
  };

  it("respondem sozinhos, cada um no seu tempo, e jogam quando chega a vez", () => {
    const { c, clock } = room(withBots());
    c.dispatch("ana", { type: "act", action: "vaquinha" });
    expect(waitingFor(c.state)).toEqual(["bia", "caio"]);
    clock.advance(TIMING.BOT_REPLY_MAX_MS);
    expect(c.state.step.k === "react" && c.state.step.waiting.length === 2).toBe(false);
    // Whatever they decide, it always comes back to somebody human or to the end.
    for (let i = 0; i < 400 && c.state.phase === "playing" && !waitingFor(c.state).includes("ana"); i++) clock.advance(500);
    expect(c.state.phase === "game_over" || waitingFor(c.state).includes("ana")).toBe(true);
  });

  it("uma dúvida e uma carta virada dão tempo de ler antes do próximo bot", () => {
    expect(settleMs([])).toBe(0);
    expect(settleMs([{ t: "doubt", by: "a", of: "b", char: "delegada", proven: true }, { t: "lost", p: "a", char: "delegada", why: "wrong_doubt", out: false }])).toBe(TIMING.DOUBT_SETTLE_MS + TIMING.LOST_SETTLE_MS);
  });

  it("sem nenhuma pessoa viva, correm pro fim", () => {
    const s = withBots();
    const time = (alive: boolean) => {
      const { c, clock } = room();
      c.state = { ...s, turn: "bia", players: s.players.map((p) => (p.id === "ana" && !alive ? { ...p, hand: [], lost: p.hand } : p)) };
      c.setPaused(true);
      c.setPaused(false);
      const step = c.state.stepNo;
      while (c.state.stepNo === step) clock.advance(10);
      return clock.now();
    };
    expect(time(false)).toBeLessThan(time(true) * 0.6);
  });

  it("nada muda, nada é transmitido", () => {
    const { c, commits } = room(withBots());
    const before = commits();
    c.dispatch("ana", { type: "emoji", emoji: "👏" });
    c.setConnected("ana", true);
    c.dispatch("bia", { type: "reply", step: 99, reply: { answer: "pass" } });
    expect(commits()).toBe(before);
  });
});
