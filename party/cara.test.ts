import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CaraRoom from "./cara";
import { FakeConn, makeHarness, stubSupabase } from "./test-utils";
import { deckPool } from "../src/lib/cara/catalog";
import { BOT_ID, CARA_VERSION, createLobby } from "../src/lib/cara/engine";
import type { CaraState, CaraView } from "../src/lib/cara/engine";
import { TIMING } from "../src/lib/cara/timing";
import { REACTION_EMOJIS } from "../src/lib/party-codes";

// Cara a Cara room server with fake connections: what the base does not cover. Each person's secret character and
// flipped cards reach only them (never the other player or a spectator) until the round ends, the room keeps 2
// players, and the match result goes to the history.

let history: { room_id: string; winner_name: string; players_summary: { name: string; score: number }[] }[] = [];

beforeEach(() => {
  history = [];
  stubSupabase(history);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type StateMsg = { type: string; state: CaraView; now: number };
const view = (c: FakeConn) => c.last<StateMsg>("state")?.state;
const ctlOf = (h: ReturnType<typeof makeHarness>) => (h.server as unknown as { controller: { state: CaraState } }).controller;
const allJson = (c: FakeConn) => c.sent.map((m) => JSON.stringify(m)).join("\n");

async function match(bestOf = 1) {
  const h = makeHarness(CaraRoom);
  const ana = await h.connect("Ana");
  const bia = await h.connect("Bia");
  const zed = await h.connect("Zed");
  await h.say(ana, { type: "join", name: "x" });
  await h.say(bia, { type: "join", name: "Bia" });
  await h.say(zed, { type: "join", name: "Zed" });
  await h.say(ana, { type: "set_best_of", bestOf });
  await h.say(ana, { type: "start" });
  return { ...h, ana, bia, zed };
}

describe("sala", () => {
  it("2 jogadores; o 3º assiste; só o host começa", async () => {
    const h = makeHarness(CaraRoom);
    const ana = await h.connect("Ana");
    const bia = await h.connect("Bia");
    const zed = await h.connect("Zed");
    await h.say(ana, { type: "join", name: "x" });
    await h.say(ana, { type: "start" });
    expect(ana.sent.pop()).toEqual({ type: "error", error: "not_enough_players" });
    await h.say(bia, { type: "join", name: "Bia" });
    await h.say(zed, { type: "join", name: "Zed" });
    expect(zed.sent.pop()).toEqual({ type: "error", error: "room_full" });
    expect(view(zed)!.players.map((p) => p.id)).toEqual(["Ana", "Bia"]);
    await h.say(bia, { type: "start" });
    expect(bia.sent.pop()).toEqual({ type: "error", error: "not_host" });
    await h.say(ana, { type: "set_deck", deck: "anime" });
    await h.say(ana, { type: "start" });
    expect(view(bia)!).toMatchObject({ phase: "playing", deck: "anime" });
    expect(view(bia)!.board).toHaveLength(30);
  });

  it("cada baralho de uma série (JoJo, Hora de Aventura, Arcane, X-Men) dá um tabuleiro só dele", async () => {
    for (const deck of ["jojo", "adventure", "arcane", "xmen"] as const) {
      const h = makeHarness(CaraRoom);
      const ana = await h.connect("Ana");
      const bia = await h.connect("Bia");
      await h.say(ana, { type: "join", name: "Ana" });
      await h.say(bia, { type: "join", name: "Bia" });
      await h.say(ana, { type: "set_deck", deck });
      expect(view(bia)!.deck).toBe(deck);
      await h.say(ana, { type: "start" });
      const v = view(bia)!;
      expect(v).toMatchObject({ phase: "playing", deck });
      const pool = new Set(deckPool(deck));
      expect(v.board).toHaveLength(30);
      expect(v.board.every((id) => pool.has(id))).toBe(true);
      expect(pool.has(v.mySecret!)).toBe(true);
    }
  });
});

describe("segredo pela rede", () => {
  it("o personagem e as cartas viradas de cada um só chegam pra ele", async () => {
    const h = await match();
    const st = ctlOf(h).state;
    const secretA = st.round!.secrets.Ana;
    const secretB = st.round!.secrets.Bia;
    const filler = st.round!.board.filter((c) => c !== secretA && c !== secretB);
    await h.say(h.ana, { type: "flip", characterId: filler[0], down: true });
    await h.say(h.bia, { type: "flip", characterId: filler[1], down: true });
    await h.say(h.bia, { type: "flip", characterId: filler[2], down: true });

    expect(view(h.ana)!.mySecret).toBe(secretA);
    expect(view(h.bia)!.mySecret).toBe(secretB);
    expect(view(h.ana)!.myDown).toEqual([filler[0]]);
    expect(view(h.bia)!.myDown).toEqual([filler[1], filler[2]]);
    expect(view(h.zed)!.mySecret).toBeNull();
    expect(view(h.ana)!.players.map((p) => p.standing)).toEqual([29, 28]);

    // In everything each one received, the other's secret only ever shows up inside the board list.
    const outsideBoard = (c: FakeConn) => c.sent.map((m) => (m.type === "state" ? JSON.stringify({ ...(m.state as object), board: [] }) : JSON.stringify(m))).join("\n");
    expect(outsideBoard(h.ana)).not.toContain(`"${secretB}"`);
    expect(outsideBoard(h.bia)).not.toContain(`"${secretA}"`);
    expect(outsideBoard(h.zed)).not.toContain(`"${secretA}"`);
    expect(outsideBoard(h.zed)).not.toContain(`"${secretB}"`);
    // Bia's flipped cards never reach Ana (only the count does).
    expect(outsideBoard(h.ana)).not.toContain(`"${filler[1]}"`);
    expect(outsideBoard(h.ana)).not.toContain(`"${filler[2]}"`);
  });

  it("pergunta, resposta e chute certo; o fim da partida vai pro histórico", async () => {
    const h = await match(1);
    const st = ctlOf(h).state;
    const asker = st.turnId === "Ana" ? h.ana : h.bia;
    const answerer = st.turnId === "Ana" ? h.bia : h.ana;
    await h.say(asker, { type: "ask", text: "É do tipo Fogo?" });
    expect(view(answerer)!.questions).toEqual([{ by: asker === h.ana ? "Ana" : "Bia", text: "É do tipo Fogo?", answer: null }]);
    await h.say(asker, { type: "answer", answer: "yes" });
    expect(asker.sent.pop()).toEqual({ type: "error", error: "not_your_turn" });
    await h.say(answerer, { type: "answer", answer: "no" });
    expect(view(h.zed)!.questions[0].answer).toBe("no");
    // now the answerer asks or guesses: guesses right
    const target = ctlOf(h).state.round!.secrets[asker === h.ana ? "Ana" : "Bia"];
    await h.say(answerer, { type: "guess", characterId: target });
    expect(view(h.zed)!.phase).toBe("round_end");
    expect(view(h.zed)!.secrets).toEqual(ctlOf(h).state.round!.secrets);
    await h.say(h.ana, { type: "ready" });
    await h.say(h.bia, { type: "ready" });
    expect(view(h.ana)!.phase).toBe("game_over");
    await vi.waitFor(() => expect(history).toHaveLength(1));
    const winner = answerer === h.ana ? "Ana" : "Bia";
    expect(history[0]).toMatchObject({ room_id: "CARA:ABCD", winner_name: winner });
    expect(history[0].players_summary[0]).toEqual({ name: winner, score: 1 });
  });

  it("pergunta por voz: quem respondeu toca e a vez passa; o toque atrasado de quem perguntou não muda nada", async () => {
    const h = await match(1);
    const askerId = ctlOf(h).state.turnId!;
    const asker = askerId === "Ana" ? h.ana : h.bia;
    const answerer = askerId === "Ana" ? h.bia : h.ana;
    const answererId = askerId === "Ana" ? "Bia" : "Ana";
    await h.say(h.zed, { type: "aloud", seen: 0 });
    expect(h.zed.sent.pop()).toEqual({ type: "error", error: "not_a_player" });
    await h.say(answerer, { type: "aloud", seen: 0 });
    expect(view(h.zed)!).toMatchObject({ turnId: answererId, step: "ask", questions: [{ by: askerId, text: "", answer: "aloud" }] });
    const before = asker.sent.length;
    await h.say(asker, { type: "aloud", seen: 0 });
    expect(asker.sent.length).toBe(before); // no error and no new state: the turn had already passed
    expect(ctlOf(h).state.turnId).toBe(answererId);
  });

  it("W.O.: com o outro fora por 1 minuto, quem ficou encerra e leva", async () => {
    vi.useFakeTimers();
    const h = await match(3);
    h.drop(h.bia);
    await h.say(h.ana, { type: "claim_walkover" });
    expect(h.ana.sent.pop()).toEqual({ type: "error", error: "cannot_claim" });
    vi.advanceTimersByTime(TIMING.WALKOVER_MS);
    await h.say(h.ana, { type: "claim_walkover" });
    expect(view(h.ana)!).toMatchObject({ phase: "game_over", winnerId: "Ana", walkover: true });
  });
});

describe("chute livre", () => {
  it("o erro passa a vez pela rede; a carta virada só chega pra quem chutou", async () => {
    const h = makeHarness(CaraRoom);
    const ana = await h.connect("Ana");
    const bia = await h.connect("Bia");
    const zed = await h.connect("Zed");
    await h.say(ana, { type: "join", name: "Ana" });
    await h.say(bia, { type: "join", name: "Bia" });
    await h.say(bia, { type: "set_guess_mode", guessMode: "free" });
    expect(bia.sent.pop()).toEqual({ type: "error", error: "not_host" });
    await h.say(ana, { type: "set_guess_mode", guessMode: "free" });
    expect(view(zed)!.guessMode).toBe("free");
    await h.say(ana, { type: "start" });
    const st = ctlOf(h).state;
    const [asker, other] = st.turnId === "Ana" ? [ana, bia] : [bia, ana];
    const askerId = st.turnId!;
    const otherId = askerId === "Ana" ? "Bia" : "Ana";
    const wrong = st.round!.board.find((c) => c !== st.round!.secrets[otherId])!;
    await h.say(asker, { type: "guess", characterId: wrong });
    expect(view(zed)!).toMatchObject({ phase: "playing", turnId: otherId, step: "ask", questions: [{ by: askerId, answer: "miss", characterId: wrong }] });
    expect(view(asker)!.myDown).toEqual([wrong]);
    expect(view(other)!.myDown).toEqual([]);
    expect(view(zed)!.myDown).toEqual([]);
  });
});

describe("Sim, pergunta de novo", () => {
  it("o host liga na sala; pela rede, um Sim deixa a vez com quem perguntou", async () => {
    const h = makeHarness(CaraRoom);
    const ana = await h.connect("Ana");
    const bia = await h.connect("Bia");
    await h.say(ana, { type: "join", name: "Ana" });
    await h.say(bia, { type: "join", name: "Bia" });
    await h.say(bia, { type: "set_yes_again", yesAgain: true });
    expect(bia.sent.pop()).toEqual({ type: "error", error: "not_host" });
    await h.say(ana, { type: "set_yes_again", yesAgain: true });
    expect(view(bia)!.yesAgain).toBe(true);
    await h.say(ana, { type: "start" });
    const askerId = ctlOf(h).state.turnId!;
    const [asker, answerer] = askerId === "Ana" ? [ana, bia] : [bia, ana];
    await h.say(asker, { type: "ask", text: "É azul?" });
    await h.say(answerer, { type: "answer", answer: "yes" });
    expect(view(answerer)!).toMatchObject({ turnId: askerId, step: "ask" });
    await h.say(asker, { type: "ask", text: "Tem asas?" });
    await h.say(answerer, { type: "answer", answer: "no" });
    expect(view(asker)!.turnId).not.toBe(askerId);
  });
});

describe("robô de teste", () => {
  it("o host chama o robô, ele joga pela rede e a partida contra ele não vai pro histórico", async () => {
    vi.useFakeTimers();
    const h = makeHarness(CaraRoom);
    const ana = await h.connect("Ana");
    const zed = await h.connect("Zed");
    await h.say(ana, { type: "join", name: "Ana" });
    await h.say(zed, { type: "add_bot" });
    expect(zed.sent.pop()).toEqual({ type: "error", error: "not_host" });
    await h.say(ana, { type: "add_bot" });
    expect(view(ana)!.players.map((p) => [p.id, p.bot])).toEqual([["Ana", false], [BOT_ID, true]]);
    await h.say(ana, { type: "set_best_of", bestOf: 1 });
    await h.say(ana, { type: "start" });
    expect(view(ana)!.phase).toBe("playing");
    // whoever starts, the bot moves on its own within its think time
    if (ctlOf(h).state.turnId === BOT_ID) {
      vi.advanceTimersByTime(TIMING.BOT_THINK_MAX_MS);
      expect(view(ana)!).toMatchObject({ turnId: "Ana", step: "answer" });
      await h.say(ana, { type: "answer", answer: "yes" });
    }
    await h.say(ana, { type: "ask", text: "É do tipo Fogo?" });
    vi.advanceTimersByTime(TIMING.BOT_THINK_MAX_MS);
    // (look the question up: the robot may already have asked its own one within the same think window)
    expect(["yes", "no", "unsure"]).toContain(view(ana)!.questions.find((q) => q.by === "Ana" && q.text === "É do tipo Fogo?")!.answer);
    expect(view(ana)!.mySecret).not.toBeNull();
    // the bot's secret stays on the server too (its id is on the public board, so look for it as a secret)
    const botSecret = ctlOf(h).state.round!.secrets[BOT_ID];
    for (const c of [ana, zed]) {
      expect(allJson(c)).not.toContain(`"mySecret":"${botSecret}"`);
      expect(allJson(c)).not.toContain(`"${BOT_ID}":"${botSecret}"`);
    }
    // having answered, the bot asks next (one of the deck's ideas); Ana answers and it is her turn again
    vi.advanceTimersByTime(TIMING.BOT_THINK_MAX_MS);
    expect(view(ana)!).toMatchObject({ turnId: "Ana", step: "answer" });
    expect(view(ana)!.questions.at(-1)!.by).toBe(BOT_ID);
    await h.say(ana, { type: "answer", answer: "no" });
    // Ana guesses wrong: the bot takes the match, which stays out of the history
    const wrong = ctlOf(h).state.round!.board.find((c) => c !== ctlOf(h).state.round!.secrets[BOT_ID])!;
    await h.say(ana, { type: "guess", characterId: wrong });
    await h.say(ana, { type: "ready" });
    expect(view(ana)!).toMatchObject({ phase: "game_over", winnerId: BOT_ID });
    vi.useRealTimers();
    await new Promise((r) => setTimeout(r, 50));
    expect(history).toHaveLength(0);
  });
});

describe("sala: cantos", () => {
  it("reação vai pros outros (não volta pra quem mandou); emoji fora da lista é ignorado", async () => {
    const h = await match(1);
    const emoji = REACTION_EMOJIS[0];
    const before = h.ana.sent.length;
    await h.say(h.ana, { type: "emoji", emoji });
    expect(h.bia.last<{ type: string }>("emoji")).toEqual({ type: "emoji", emoji, fromPlayerId: "Ana" });
    expect(h.zed.last<{ type: string }>("emoji")).toEqual({ type: "emoji", emoji, fromPlayerId: "Ana" });
    expect(h.ana.sent.length).toBe(before);
    const biaBefore = h.bia.sent.length;
    await h.say(h.ana, { type: "emoji", emoji: "<script>" });
    expect(h.bia.sent.length).toBe(biaBefore);
  });

  it("no lobby quem cai tem 15 s pra voltar; depois sai da sala e o host passa pro outro", async () => {
    vi.useFakeTimers();
    const h = makeHarness(CaraRoom);
    const ana = await h.connect("Ana");
    const bia = await h.connect("Bia");
    await h.say(ana, { type: "join", name: "Ana" });
    await h.say(bia, { type: "join", name: "Bia" });
    h.drop(ana);
    expect(view(bia)!.players.find((p) => p.id === "Ana")!.connected).toBe(false);
    vi.advanceTimersByTime(14_000);
    expect(view(bia)!.players).toHaveLength(2);
    vi.advanceTimersByTime(2_000);
    expect(view(bia)!.players.map((p) => p.id)).toEqual(["Bia"]);
    expect(view(bia)!.hostId).toBe("Bia");
  });

  it("quem volta dentro dos 15 s continua na sala (e continua host)", async () => {
    vi.useFakeTimers();
    const h = makeHarness(CaraRoom);
    const ana = await h.connect("Ana");
    const bia = await h.connect("Bia");
    await h.say(ana, { type: "join", name: "Ana" });
    await h.say(bia, { type: "join", name: "Bia" });
    h.drop(ana);
    vi.advanceTimersByTime(5_000);
    const again = await h.connect("Ana");
    await h.say(again, { type: "join", name: "Ana" });
    vi.advanceTimersByTime(20_000);
    expect(view(bia)!.players.map((p) => [p.id, p.connected])).toEqual([["Ana", true], ["Bia", true]]);
    expect(view(bia)!.hostId).toBe("Ana");
  });

  it("o host sozinho com o robô cai no lobby: passados os 15 s a sala fica vazia (o robô não fica sozinho)", async () => {
    vi.useFakeTimers();
    const h = makeHarness(CaraRoom);
    const ana = await h.connect("Ana");
    await h.say(ana, { type: "join", name: "Ana" });
    await h.say(ana, { type: "add_bot" });
    h.drop(ana);
    vi.advanceTimersByTime(16_000);
    expect(ctlOf(h).state.players).toEqual([]);
    const bia = await h.connect("Bia");
    await h.say(bia, { type: "join", name: "Bia" });
    expect(view(bia)!).toMatchObject({ hostId: "Bia", players: [{ id: "Bia" }] });
  });

  it("mensagens estranhas não derrubam a sala nem mudam o jogo", async () => {
    const h = await match(1);
    const st = ctlOf(h).state;
    for (const junk of [
      { type: "ask" },
      { type: "ask", text: { evil: true } },
      { type: "answer", answer: "talvez" },
      { type: "guess", characterId: 42 },
      { type: "flip", characterId: "p1", down: "yes" },
      { type: "aloud", seen: "0" },
      { type: "set_deck", deck: "../../etc" },
      { type: "nao_existe" },
      { nada: 1 },
    ]) {
      await h.say(h.ana, junk);
    }
    await h.server.onMessage!("isso não é json", h.ana as never);
    expect(ctlOf(h).state.round).toEqual(st.round);
    expect(ctlOf(h).state.turnId).toBe(st.turnId);
    // and the room still works
    const asker = st.turnId === "Ana" ? h.ana : h.bia;
    await h.say(asker, { type: "ask", text: "É azul?" });
    expect(ctlOf(h).state.step).toBe("answer");
  });
});

describe("salvar e restaurar", () => {
  it("sala de formato antigo volta pro lobby; sala atual volta com todo mundo desconectado", async () => {
    const old = makeHarness(CaraRoom, { storage: { state: { version: 0, phase: "playing" } } });
    await old.server.onStart!();
    expect(ctlOf(old).state.phase).toBe("lobby");

    const saved: CaraState = {
      ...createLobby(),
      version: CARA_VERSION,
      players: [
        { id: "Ana", name: "Ana", connected: true, wins: 1, awaySince: null },
        { id: BOT_ID, name: "Robô (teste)", connected: true, wins: 0, awaySince: null },
      ],
    };
    const h = makeHarness(CaraRoom, { storage: { state: saved } });
    await h.server.onStart!();
    expect(ctlOf(h).state.players[0]).toMatchObject({ connected: false, wins: 1 });
    expect(ctlOf(h).state.players[1]).toMatchObject({ id: BOT_ID, connected: true }); // the bot has no connection to lose
  });
});
