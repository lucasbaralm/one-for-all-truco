import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdedonhaRoom from "./adedonha";
import { FakeConn, makeHarness, stubSupabase } from "./test-utils";
import { ADEDONHA_VERSION } from "../src/lib/adedonha/engine";
import type { AdedonhaState, AdedonhaView } from "../src/lib/adedonha/engine";
import { TIMING, writingMs } from "../src/lib/adedonha/timing";

// The Adedonha room server end to end with fake connections: what matters here is what the base
// doesn't cover. While writing, each person receives only their OWN answers (and the others' counts)
// in EVERY message; from the review on everybody gets the whole table; `now` goes along.

let history: { room_id: string; winner_name: string; players_summary: { name: string; score: number }[] }[] = [];

beforeEach(() => {
  history = [];
  stubSupabase(history);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type StateMsg = { type: string; state: AdedonhaView; now: number };
const msg = (c: FakeConn) => c.last<StateMsg>("state");
const view = (c: FakeConn) => msg(c)?.state;
type Ctl = { state: AdedonhaState; clock(): number; resume(): void };
const ctlOf = (h: ReturnType<typeof makeHarness>) => (h.server as unknown as { controller: Ctl }).controller;
const allJson = (c: FakeConn) => c.sent.map((m) => JSON.stringify(m)).join("\n");
/** One answer per category of the match (all of them start with the letter). */
const everyField = (c: FakeConn, letter: string, tag: string) => Object.fromEntries(view(c)!.categories.map((k) => [k.id, `${letter}${tag}${k.id}`]));

/** Alice (host), Bob and Carol at the table, match started, already writing (fake timers on). */
async function threeWriting(rounds = 3) {
  vi.useFakeTimers();
  const h = makeHarness(AdedonhaRoom);
  const alice = await h.connect("Alice");
  const bob = await h.connect("Bob");
  const carol = await h.connect("Carol");
  await h.say(alice, { type: "join", name: "x" });
  await h.say(bob, { type: "join", name: "Bob" });
  await h.say(carol, { type: "join", name: "Carol" });
  await h.say(alice, { type: "set_rounds", rounds });
  await h.say(alice, { type: "start" });
  vi.advanceTimersByTime(TIMING.DRAW_MS);
  const letter = view(alice)!.letter!;
  return { ...h, alice, bob, carol, letter };
}

describe("autenticação (a mesma da base dos jogos)", () => {
  it("recusa token que não bate (4001) e avisa quando o Supabase está fora (4002)", async () => {
    const { connect } = makeHarness(AdedonhaRoom);
    expect((await connect("Mallory", "user:Alice")).closed).toEqual([[4001, "unauthorized"]]);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect((await connect("Alice")).closed).toEqual([[4002, "auth_unavailable"]]);
  });
});

describe("sala", () => {
  it("o nome vem da identidade verificada; só o host configura e começa; precisa de 2", async () => {
    const h = makeHarness(AdedonhaRoom);
    const alice = await h.connect("Alice");
    const bob = await h.connect("Bob");
    await h.say(alice, { type: "join", name: "Rainha do Stop" });
    await h.say(alice, { type: "start" });
    expect(alice.sent.pop()).toEqual({ type: "error", error: "not_enough_players" });
    await h.say(bob, { type: "join", name: "Bob" });
    expect(view(alice)!.players.map((p) => p.name)).toEqual(["Alice", "Bob"]);
    await h.say(bob, { type: "toggle_category", id: "mse" });
    expect(bob.sent.pop()).toEqual({ type: "error", error: "not_host" });
    await h.say(alice, { type: "toggle_category", id: "mse" });
    await h.say(alice, { type: "add_category", label: "Time de futebol" });
    await h.say(alice, { type: "set_seconds", seconds: 90 });
    const v = view(bob)!;
    expect(v.settings.seconds).toBe(90);
    expect(v.categories.map((c) => c.short)).toContain("MSÉ");
    expect(v.categories.map((c) => c.label)).toContain("Time de futebol");
    await h.say(alice, { type: "start" });
    expect(view(bob)!.phase).toBe("drawing");
    expect(view(bob)!.letter).toBeNull();
  });

  it("a sala é de 10 pessoas: a 11ª chega como espectadora", async () => {
    const h = makeHarness(AdedonhaRoom);
    const conns: FakeConn[] = [];
    for (let i = 0; i < 11; i++) {
      const c = await h.connect(`P${i}`);
      await h.say(c, { type: "join", name: `P${i}` });
      conns.push(c);
    }
    expect(conns[10].sent.pop()).toEqual({ type: "error", error: "room_full" });
    expect(view(conns[0])!.players).toHaveLength(10);
    expect(view(conns[10])!.players.map((p) => p.name)).not.toContain("P10");
  });
});

describe("as respostas ficam em segredo até a conferência", () => {
  it("cada um recebe só as próprias; dos outros, só quantas preencheram; em NENHUMA mensagem", async () => {
    const h = await threeWriting();
    const dani = await h.connect("Dani"); // arrives after the start: spectator
    await h.say(dani, { type: "join", name: "Dani" });
    expect(dani.sent.pop()).toEqual({ type: "error", error: "game_in_progress" });

    const L = h.letter;
    await h.say(h.alice, { type: "answers", round: 1, answers: { nome: `${L}alicesecreta`, animal: `${L}bichoalice` } });
    await h.say(h.bob, { type: "answers", round: 1, answers: { nome: `${L}bobsecreto` } });
    expect(view(h.alice)!.myAnswers).toEqual({ nome: `${L}alicesecreta`, animal: `${L}bichoalice` });
    expect(view(h.bob)!.myAnswers).toEqual({ nome: `${L}bobsecreto` });
    expect(view(h.carol)!.myAnswers).toEqual({});
    expect(view(dani)!.myAnswers).toBeNull();
    expect(view(h.carol)!.players.map((p) => p.filled)).toEqual([2, 1, 0]);
    for (const c of [h.bob, h.carol, dani]) expect(allJson(c)).not.toContain("alicesecreta");
    for (const c of [h.alice, h.carol, dani]) expect(allJson(c)).not.toContain("bobsecreto");
    for (const c of [h.alice, h.bob, h.carol, dani]) expect(view(c)!.board).toBeNull();

    // the time runs out; during the grace window it is still secret
    vi.advanceTimersByTime(writingMs(120));
    expect(view(h.carol)!.phase).toBe("stopping");
    for (const c of [h.bob, h.carol, dani]) expect(allJson(c)).not.toContain("alicesecreta");
    vi.advanceTimersByTime(TIMING.GRACE_MS);
    // review: everybody (the spectator too) sees everything
    for (const c of [h.alice, h.bob, h.carol, dani]) {
      const v = view(c)!;
      expect(v.phase).toBe("review");
      expect(v.board!.Alice.nome.answer).toBe(`${L}alicesecreta`);
      expect(v.board!.Bob.nome.answer).toBe(`${L}bobsecreto`);
    }
  });

  it("STOP: o servidor confere a própria cópia; a resposta atrasada entra no tempo de graça", async () => {
    const h = await threeWriting();
    const L = h.letter;
    await h.say(h.alice, { type: "answers", round: 1, answers: { nome: `${L}a`, animal: `${L}b` } });
    await h.say(h.alice, { type: "stop", round: 1 });
    expect(h.alice.sent.pop()).toEqual({ type: "error", error: "not_all_filled" });
    await h.say(h.alice, { type: "answers", round: 1, answers: everyField(h.alice, L, "a") });
    await h.say(h.alice, { type: "stop", round: 1 });
    expect(view(h.bob)!.phase).toBe("stopping");
    expect(view(h.bob)!.stoppedBy).toBe("Alice");
    await h.say(h.bob, { type: "answers", round: 1, answers: { nome: `${L}atrasado` } });
    vi.advanceTimersByTime(TIMING.GRACE_MS);
    await h.say(h.carol, { type: "answers", round: 1, answers: { nome: `${L}tarde` } });
    expect(h.carol.sent.pop()).toEqual({ type: "error", error: "answers_locked" });
    expect(view(h.carol)!.board!.Bob.nome.answer).toBe(`${L}atrasado`);
    expect(view(h.carol)!.board!.Carol.nome.answer).toBe("");
  });

  it("recarregar no meio da rodada devolve as minhas respostas", async () => {
    const h = await threeWriting();
    await h.say(h.bob, { type: "answers", round: 1, answers: { nome: `${h.letter}uno` } });
    h.drop(h.bob);
    const back = await h.connect("Bob");
    await h.say(back, { type: "join", name: "Bob" });
    expect(view(back)!.myAnswers).toEqual({ nome: `${h.letter}uno` });
    expect(view(back)!.players.find((p) => p.id === "Bob")!.connected).toBe(true);
  });
});

describe("conferência e partida", () => {
  it("não vale, pronto e o fim da conferência; o relógio do servidor vai junto", async () => {
    const h = await threeWriting();
    const L = h.letter;
    await h.say(h.alice, { type: "answers", round: 1, answers: { ...everyField(h.alice, L, "x"), nome: `${L}ana`, animal: `${L}igual`, cor: `${L}cor` } });
    await h.say(h.bob, { type: "answers", round: 1, answers: { animal: `${L}IGUAL!` } });
    await h.say(h.alice, { type: "stop", round: 1 });
    vi.advanceTimersByTime(TIMING.GRACE_MS);
    const m = msg(h.bob)!;
    expect(m.state.deadline - m.now).toBe(TIMING.REVIEW_MS);
    await h.say(h.alice, { type: "flag", round: 1, playerId: "Alice", categoryId: "nome", on: true });
    expect(h.alice.sent.pop()).toEqual({ type: "error", error: "own_answer" });
    await h.say(h.bob, { type: "flag", round: 1, playerId: "Alice", categoryId: "cor", on: true });
    await h.say(h.carol, { type: "flag", round: 1, playerId: "Alice", categoryId: "cor", on: true });
    const cell = view(h.alice)!.board!.Alice.cor;
    expect(cell).toMatchObject({ flags: 2, annulled: true, points: 0 });
    expect(view(h.bob)!.board!.Alice.cor.flaggedByMe).toBe(true);
    expect(view(h.alice)!.board!.Alice.animal).toMatchObject({ repeated: true, points: 5 });
    for (const c of [h.alice, h.bob, h.carol]) await h.say(c, { type: "ready", round: 1, ready: true });
    vi.advanceTimersByTime(TIMING.READY_SETTLE_MS);
    const r = view(h.carol)!;
    expect(r.phase).toBe("results");
    // Alice: 8 fields, "cor" annulled (0), "animal" repeated with Bob (5), the other 6 unique (60)
    expect(r.roundPoints).toEqual({ Alice: 65, Bob: 5, Carol: 0 });
    expect(r.players.map((p) => p.score)).toEqual([65, 5, 0]);
  });

  it("sem ninguém conectado o servidor pausa; quem volta encontra a fase com o tempo inteiro", async () => {
    const h = await threeWriting();
    const ctl = ctlOf(h);
    h.drop(h.alice);
    h.drop(h.bob);
    h.drop(h.carol);
    vi.advanceTimersByTime(10 * writingMs(120));
    expect(ctl.state.phase).toBe("writing");
    const back = await h.connect("Alice");
    await h.say(back, { type: "join", name: "Alice" });
    expect(ctl.state.phase).toBe("writing");
    expect(ctl.state.deadline - ctl.clock()).toBe(writingMs(120));
  });

  it("grava o histórico (prefixo ADEDONHA:) com o total de pontos de cada um", async () => {
    const h = await threeWriting(3);
    for (let n = 1; n <= 3; n++) {
      const L = view(h.alice)!.letter!;
      await h.say(h.bob, { type: "answers", round: n, answers: { nome: `${L}bob${n}` } });
      vi.advanceTimersByTime(writingMs(120) + TIMING.GRACE_MS + TIMING.REVIEW_MS + TIMING.RESULTS_MS + TIMING.DRAW_MS);
    }
    vi.useRealTimers();
    expect(view(h.carol)!.phase).toBe("game_over");
    expect(view(h.carol)!.winnerId).toBe("Bob");
    await vi.waitFor(() => expect(history).toHaveLength(1));
    expect(history[0]).toMatchObject({ room_id: "ADEDONHA:ABCD", winner_name: "Bob" });
    expect(history[0].players_summary).toEqual([
      { name: "Bob", score: 30 },
      { name: "Alice", score: 0 },
      { name: "Carol", score: 0 },
    ]);
  });
});

describe("salas salvas por uma versão antiga", () => {
  it("formato diferente volta pro lobby em vez de quebrar", async () => {
    const old = { phase: "playing", players: [{ id: "x", name: "X", connected: true }], letter: "M", answers: {} };
    const h = makeHarness(AdedonhaRoom, { storage: { state: old } });
    await h.server.onStart!();
    const alice = await h.connect("Alice");
    expect(view(alice)!.phase).toBe("lobby");
    expect(view(alice)!.players).toEqual([]);
  });

  it("estado salvo na versão atual é restaurado, com todo mundo desconectado até reentrar", async () => {
    const h0 = await threeWriting();
    await h0.say(h0.alice, { type: "answers", round: 1, answers: { nome: `${h0.letter}guardada` } });
    vi.useRealTimers();
    await vi.waitFor(() => expect((h0.store.get("state") as AdedonhaState).round?.answers.Alice?.nome).toBe(`${h0.letter}guardada`));
    const persisted = h0.store.get("state") as AdedonhaState;
    expect(persisted.version).toBe(ADEDONHA_VERSION);
    const h = makeHarness(AdedonhaRoom, { storage: { state: persisted } });
    await h.server.onStart!();
    const alice = await h.connect("Alice");
    expect(view(alice)!.phase).toBe("writing");
    expect(view(alice)!.myAnswers).toEqual({ nome: `${h0.letter}guardada` });
    expect(view(alice)!.players.every((p) => !p.connected)).toBe(true);
  });
});
