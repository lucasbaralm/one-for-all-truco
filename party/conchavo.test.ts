import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { charOf } from "../src/lib/conchavo/cards";
import type { ConchavoController } from "../src/lib/conchavo/controller";
import type { ConchavoState, ConchavoView } from "../src/lib/conchavo/engine";
import { card, table } from "../src/lib/conchavo/testing";
import ConchavoRoom from "./conchavo";
import { FakeConn, makeHarness, stubSupabase } from "./test-utils";

// Conchavo room server with fake connections. What matters most here: hands, the deck, the drawn card and what somebody
// peeked at never leave the server for whoever should not know.

let history: { room_id: string; winner_name: string; players_summary: { name: string; score: number }[] }[] = [];
beforeEach(() => {
  history = [];
  stubSupabase(history);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const view = (c: FakeConn) => c.last<{ type: string; state: ConchavoView }>("state")!.state;
const ctl = (h: { server: unknown }) => (h.server as { controller: ConchavoController }).controller;

/** Ana (host, plays first), Bia and Caio with chosen allies, and Duda only watching. */
async function match(coins: Partial<Record<"Ana" | "Bia" | "Caio", number>> = {}) {
  const h = makeHarness(ConchavoRoom, { game: "conchavo" });
  const [ana, bia, caio] = [await h.connect("Ana"), await h.connect("Bia"), await h.connect("Caio")];
  for (const [c, name] of [[ana, "x"], [bia, "Bia"], [caio, "Caio"]] as const) await h.say(c, { type: "join", name });
  await h.say(ana, { type: "start" });
  const s = table({
    Ana: { hand: [card("fofoqueira"), card("benzedeira")], coins: coins.Ana },
    Bia: { hand: [card("delegada"), card("boiadeiro")], coins: coins.Bia },
    Caio: { hand: [card("trambiqueiro"), card("sanfoneiro")], coins: coins.Caio },
  });
  ctl(h).state = { ...s, hostId: "Ana", deadline: Date.now() + 60_000 };
  const duda = await h.connect("Duda");
  await h.say(duda, { type: "join", name: "Duda" });
  for (const c of [ana, bia, caio, duda]) c.sent = [];
  const pass = async (...who: FakeConn[]) => {
    for (const c of who) await h.say(c, { type: "reply", step: ctl(h).state.stepNo, reply: { answer: "pass" } });
  };
  return { ...h, h, ana, bia, caio, duda, pass };
}

describe("sala do Conchavo", () => {
  it("o nome vem da identidade, só o host inicia, e quem chega depois assiste", async () => {
    const h = makeHarness(ConchavoRoom, { game: "conchavo" });
    const ana = await h.connect("Ana");
    const bia = await h.connect("Bia");
    await h.say(ana, { type: "join", name: "Rainha" });
    await h.say(bia, { type: "join", name: "Bia" });
    expect(view(ana).players.map((p) => p.name)).toEqual(["Ana", "Bia"]);
    await h.say(bia, { type: "start" });
    expect(bia.last("error")).toEqual({ type: "error", error: "not_host" });
    await h.say(ana, { type: "start" });
    expect(view(bia).hand).toHaveLength(2);
    const duda = await h.connect("Duda");
    await h.say(duda, { type: "join", name: "Duda" });
    expect(duda.last("error")).toEqual({ type: "error", error: "game_in_progress" });
    expect(view(duda).hand).toEqual([]);
  });

  it("um estado salvo de outra versão das regras volta pro lobby", async () => {
    const old = { ...table({ Ana: { hand: [0, 1] }, Bia: { hand: [2, 3] } }), version: 0 };
    const h = makeHarness(ConchavoRoom, { game: "conchavo", storage: { state: old } });
    await h.server.onStart();
    expect(ctl(h).state).toMatchObject({ phase: "lobby", players: [] });
  });

  it("um estado salvo continua, com todo mundo desconectado até voltar", async () => {
    const saved = table({ Ana: { hand: [0, 1] }, Bia: { hand: [2, 3] } });
    const h = makeHarness(ConchavoRoom, { game: "conchavo", storage: { state: saved } });
    await h.server.onStart();
    expect(ctl(h).state.players.map((p) => p.connected)).toEqual([false, false]);
    const ana = await h.connect("Ana");
    await h.say(ana, { type: "join", name: "Ana" });
    expect(view(ana).hand.map((c) => c.card)).toEqual([0, 1]);
    expect(view(ana).players[0].connected).toBe(true);
  });
});

describe("segredos", () => {
  /** Every raw "state" this connection got, checked against a table where I know everything. */
  const leaks = (c: FakeConn, allowed: string[]) =>
    c.sent.filter((m) => m.type === "state").flatMap((m) => {
      const v = (m as unknown as { state: ConchavoView }).state;
      const raw = JSON.stringify({ ...v, hand: [], blockWith: [], actions: [] });
      const bad: string[] = [];
      if (/"(deck|stats|card)":/.test(raw)) bad.push("campo secreto");
      if (v.players.some((p) => p.hand !== null)) bad.push("mão dos outros");
      for (const e of v.events) if (e.t === "peek" && e.char && !allowed.includes("peek")) bad.push("espiada");
      if (v.peeks.length > 0 && !allowed.includes("peeks")) bad.push("peeks");
      if (v.drawn && !allowed.includes("drawn")) bad.push("carta comprada");
      return bad;
    });

  it("a espiada: só quem viu e quem foi visto sabem quem era", async () => {
    const t = await match();
    await t.h.say(t.ana, { type: "act", action: "espiar", target: "Bia" });
    await t.pass(t.bia, t.caio);
    const saw = ctl(t.h).state.peeks[0];
    expect(view(t.ana).peeks).toEqual([{ of: "Bia", char: charOf(saw.card) }]);
    expect(leaks(t.caio, [])).toEqual([]);
    expect(leaks(t.duda, [])).toEqual([]);
    expect(leaks(t.bia, ["peek"])).toEqual([]);
    expect(leaks(t.ana, ["peek", "peeks"])).toEqual([]);
    expect(t.caio.sent.length).toBeGreaterThan(0);
  });

  it("a benzida: a carta comprada só aparece pra quem comprou", async () => {
    const t = await match();
    await t.h.say(t.ana, { type: "act", action: "benzer" });
    await t.pass(t.bia, t.caio);
    expect(view(t.ana).drawn).not.toBeNull();
    for (const c of [t.bia, t.caio, t.duda]) {
      expect(view(c).step).toEqual({ k: "swap", who: "Ana" });
      expect(leaks(c, [])).toEqual([]);
    }
    await t.h.say(t.bia, { type: "give_back", card: 5 });
    expect(t.bia.last("error")).toEqual({ type: "error", error: "not_your_call" });
    await t.h.say(t.ana, { type: "give_back", card: card("fofoqueira") });
    expect(view(t.ana).hand).toHaveLength(2);
    expect(leaks(t.duda, [])).toEqual([]);
  });

  it("um blefe não se entrega: nada na mensagem dos outros diz se a carta existe", async () => {
    const t = await match();
    await t.h.say(t.ana, { type: "act", action: "chapeu" }); // Ana has no Sanfoneiro
    const lie = { ...view(t.bia), stepNo: 0, eventSeq: 0, deadline: 0 };
    const u = await match();
    ctl(u.h).state = { ...ctl(u.h).state, players: ctl(u.h).state.players.map((p) => (p.id === "Ana" ? { ...p, hand: [card("sanfoneiro", 1), card("benzedeira")] } : p)) };
    await u.h.say(u.ana, { type: "act", action: "chapeu" });
    expect({ ...view(u.bia), stepNo: 0, eventSeq: 0, deadline: 0 }).toEqual(lie);
  });
});

describe("partida", () => {
  it("dúvida certa: quem mentiu escolhe quem sai, e todo mundo vê a carta virada", async () => {
    const t = await match();
    await t.h.say(t.ana, { type: "act", action: "chapeu" });
    await t.h.say(t.bia, { type: "reply", step: ctl(t.h).state.stepNo, reply: { answer: "doubt" } });
    expect(view(t.duda).events).toEqual([{ t: "doubt", by: "Bia", of: "Ana", char: "sanfoneiro", proven: false }]);
    await t.h.say(t.ana, { type: "lose", card: card("fofoqueira") });
    expect(view(t.caio).players[0]).toMatchObject({ allies: 1, lost: ["fofoqueira"], hand: null });
    expect(view(t.caio).turn).toBe("Bia");
  });

  it("clique atrasado e resposta malformada são recusados só pra quem errou", async () => {
    const t = await match();
    await t.h.say(t.ana, { type: "act", action: "vaquinha" });
    await t.h.say(t.caio, { type: "reply", step: 0, reply: { answer: "doubt" } });
    expect(t.caio.last("error")).toEqual({ type: "error", error: "too_late" });
    await t.h.say(t.caio, { type: "reply", step: ctl(t.h).state.stepNo, reply: "sim" });
    expect(t.caio.last("error")).toEqual({ type: "error", error: "bad_reply" });
    expect(t.bia.last("error")).toBeUndefined();
  });

  it("o bot responde sozinho e a sala vazia para", async () => {
    vi.useFakeTimers();
    const h = makeHarness(ConchavoRoom, { game: "conchavo" });
    const ana = await h.connect("Ana");
    await h.say(ana, { type: "join", name: "Ana" });
    await h.say(ana, { type: "add_bot", level: "easy" });
    await h.say(ana, { type: "start" });
    ctl(h).state = { ...ctl(h).state, turn: "Ana" } as ConchavoState;
    await h.say(ana, { type: "act", action: "vaquinha" });
    const step = ctl(h).state.stepNo;
    vi.advanceTimersByTime(3000);
    expect(ctl(h).state.stepNo).toBeGreaterThan(step);
    h.drop(ana);
    const frozen = ctl(h).state.stepNo;
    vi.advanceTimersByTime(600_000);
    expect(ctl(h).state.stepNo).toBe(frozen);
  });

  it("acabou: grava o histórico (CONCHAVO:) com a colocação e mostra as mãos", async () => {
    const t = await match({ Ana: 8 });
    const s = ctl(t.h).state;
    ctl(t.h).state = { ...s, fallen: ["Caio"], players: s.players.map((p) => (p.id === "Caio" ? { ...p, hand: [], lost: p.hand } : p.id === "Bia" ? { ...p, hand: [p.hand[0]], lost: [p.hand[1]] } : p)) };
    await t.h.say(t.ana, { type: "act", action: "escandalo", target: "Bia" });
    expect(view(t.duda)).toMatchObject({ phase: "game_over", winnerId: "Ana" });
    expect(view(t.duda).players[0].hand).toEqual(["fofoqueira", "benzedeira"]);
    await vi.waitFor(() => expect(history).toHaveLength(1));
    expect(history[0]).toEqual({
      room_id: "CONCHAVO:ABCD",
      winner_name: "Ana",
      players_summary: [{ name: "Ana", score: 1 }, { name: "Bia", score: 2 }, { name: "Caio", score: 3 }],
    });
  });
});
