import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WORDS } from "../src/lib/rabisco/catalog";
import type { RabiscoController } from "../src/lib/rabisco/controller";
import type { RabiscoView } from "../src/lib/rabisco/engine";
import type { Shape } from "../src/lib/rabisco/ink";
import RabiscoRoom from "./rabisco";
import { FakeConn, makeHarness, stubSupabase } from "./test-utils";

// Rabisco room server with fake connections: what the base doesn't cover, that is, the secret word and the drawing, which
// travels apart from the state.

let history: { room_id: string; winner_name: string; players_summary: { name: string; score: number }[] }[] = [];

beforeEach(() => {
  history = [];
  stubSupabase(history);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const view = (c: FakeConn) => c.last<{ state: RabiscoView }>("state")!.state;
const canvas = (c: FakeConn) => c.last<{ turn: number; shapes: Shape[] }>("canvas")!;
const inks = (c: FakeConn) => c.sent.filter((m) => m.type === "ink");
const errors = (c: FakeConn) => c.sent.filter((m) => m.type === "error").map((m) => m.error);
const inside = (h: { server: RabiscoRoom }) => (h.server as unknown as { controller: RabiscoController }).controller;

const down = (p = [10, 10]) => ({ k: "down", c: 1, s: 1, p });
const move = (p = [20, 20]) => ({ k: "move", p });

/** Ana (host, draws first), Bia, Caio and a watcher who arrived after the start. */
async function table(opts: Parameters<typeof makeHarness>[1] = {}) {
  const h = makeHarness(RabiscoRoom, { game: "rabisco", ...opts });
  const ana = await h.connect("Ana");
  const bia = await h.connect("Bia");
  const caio = await h.connect("Caio");
  for (const c of [ana, bia, caio]) await h.say(c, { type: "join", name: "x" });
  await h.say(ana, { type: "set_rounds", rounds: 1 });
  await h.say(ana, { type: "start" });
  const eva = await h.connect("Eva");
  await h.say(eva, { type: "join", name: "Eva" });
  return { ...h, ana, bia, caio, eva };
}
async function drawing(opts?: Parameters<typeof makeHarness>[1]) {
  const t = await table(opts);
  const word = view(t.ana).card![1];
  await t.say(t.ana, { type: "pick", wordId: word.id });
  return { ...t, word };
}

describe("a palavra é segredo", () => {
  it("só quem desenha recebe as três opções e a palavra; nada dela aparece nas mensagens dos outros", async () => {
    const t = await table();
    const card = view(t.ana).card!;
    expect(card.map((w) => w.level)).toEqual(["easy", "medium", "hard"]);
    await t.say(t.ana, { type: "pick", wordId: card[1].id });
    await t.say(t.ana, { type: "ink", turn: 1, op: down() });
    await t.say(t.bia, { type: "guess", text: "zzzz" });
    expect(view(t.ana).word!.text).toBe(card[1].text);
    for (const c of [t.bia, t.caio, t.eva]) {
      const raw = JSON.stringify(c.sent);
      for (const w of card) {
        expect(raw).not.toContain(JSON.stringify(w.text));
        expect(raw).not.toContain(`"id":${w.id},`);
      }
      expect(raw).not.toContain("wordId");
      expect(view(c).word).toBeNull();
      expect(view(c).card).toBeNull();
      expect(view(c).pattern.every((ch) => ch === null || !/[\p{L}\p{N}]/u.test(ch))).toBe(true);
    }
  });

  it("as mensagens do desenho só levam o desenho", async () => {
    const t = await drawing();
    await t.say(t.ana, { type: "ink", turn: 1, op: { ...down(), word: "vazou" }, word: "vazou" });
    expect(Object.keys(inks(t.bia)[0]).sort()).toEqual(["op", "turn", "type"]);
    expect(inks(t.bia)[0].op).toEqual(down());
    const late = await t.connect("Gil");
    expect(Object.keys(canvas(late)).sort()).toEqual(["shapes", "turn", "type"]);
    expect(canvas(late).shapes).toEqual([{ t: "line", c: 1, s: 1, p: [10, 10] }]);
  });

  it("quem acerta passa a ver a palavra; os outros só sabem que alguém acertou; no fim, todos veem", async () => {
    const t = await drawing();
    await t.say(t.bia, { type: "guess", text: t.word.text });
    expect(view(t.bia).word!.text).toBe(t.word.text);
    expect(view(t.caio).solves.map((s) => s.p)).toEqual(["Bia"]);
    expect(view(t.caio).guesses).toEqual([{ n: 1, by: "Bia", text: null, result: "right" }]);
    expect(JSON.stringify(t.caio.sent)).not.toContain(JSON.stringify(t.word.text));
    await t.say(t.caio, { type: "guess", text: t.word.text });
    for (const c of [t.caio, t.eva]) expect([view(c).phase, view(c).word!.text]).toEqual(["turn_end", t.word.text]);
  });
});

describe("o desenho", () => {
  it("vai pra todo mundo, menos pra aba de onde veio (a outra aba de quem desenha também recebe)", async () => {
    const t = await drawing();
    const ana2 = await t.connect("Ana");
    await t.say(t.ana, { type: "ink", turn: 1, op: down() });
    await t.say(t.ana, { type: "ink", turn: 1, op: move() });
    expect(inks(t.ana)).toHaveLength(0);
    for (const c of [t.bia, t.caio, t.eva, ana2]) expect(inks(c).map((m) => (m.op as { k: string }).k)).toEqual(["down", "move"]);
    // A pen movement doesn't send the whole state again.
    const before = t.bia.sent.filter((m) => m.type === "state").length;
    await t.say(t.ana, { type: "ink", turn: 1, op: move([30, 30]) });
    expect(t.bia.sent.filter((m) => m.type === "state")).toHaveLength(before);
  });

  it("quem chega ou recarrega no meio recebe o desenho inteiro", async () => {
    const t = await drawing();
    await t.say(t.ana, { type: "ink", turn: 1, op: down() });
    await t.say(t.ana, { type: "ink", turn: 1, op: move() });
    t.drop(t.bia);
    const back = await t.connect("Bia");
    expect(canvas(back)).toEqual({ type: "canvas", turn: 1, shapes: [{ t: "line", c: 1, s: 1, p: [10, 10, 20, 20] }] });
  });

  it("um risco recusado devolve o desenho certo pra quem desenha, sem erro na tela e sem ir pros outros", async () => {
    const t = await drawing();
    await t.say(t.ana, { type: "ink", turn: 1, op: move() });
    await t.say(t.ana, { type: "ink", turn: 1, op: down([5000, 1]) });
    expect(canvas(t.ana).shapes).toEqual([]);
    expect(errors(t.ana)).toEqual([]);
    expect(inks(t.bia)).toHaveLength(0);
  });

  it("os outros não desenham, e um risco atrasado (de outro desenho) é ignorado", async () => {
    const t = await drawing();
    await t.say(t.bia, { type: "ink", turn: 1, op: down() });
    await t.say(t.eva, { type: "ink", turn: 1, op: down() });
    expect([errors(t.bia).at(-1), errors(t.eva).at(-1)]).toEqual(["not_drawer", "not_drawer"]);
    await t.say(t.ana, { type: "ink", turn: 0, op: down() });
    expect(inside(t).shapes).toEqual([]);
    expect(errors(t.ana)).toEqual([]);
  });

  it("cada desenho começa numa folha em branco, com aviso pra todos", async () => {
    vi.useFakeTimers();
    const t = await drawing();
    await t.say(t.ana, { type: "ink", turn: 1, op: down() });
    await t.say(t.ana, { type: "give_up" });
    expect(canvas(t.bia).turn).toBe(1);
    await vi.advanceTimersByTimeAsync(7000);
    expect(view(t.bia).drawerId).toBe("Bia");
    for (const c of [t.ana, t.bia, t.eva]) expect(canvas(c)).toEqual({ type: "canvas", turn: 2, shapes: [] });
    // The state comes first: the screen already knows whose paper it is.
    expect(t.ana.sent.slice(-2).map((m) => m.type)).toEqual(["state", "canvas"]);
  });

  it("sobrevive a um reinício da sala, e o de outro turno não volta", async () => {
    vi.useFakeTimers();
    const t = await drawing();
    await t.say(t.ana, { type: "ink", turn: 1, op: down() });
    await vi.advanceTimersByTimeAsync(1100);
    const saved = JSON.parse(JSON.stringify(Object.fromEntries(t.store)));
    const again = makeHarness(RabiscoRoom, { game: "rabisco", storage: saved });
    await again.server.onStart!();
    expect(canvas(await again.connect("Bia")).shapes).toHaveLength(1);

    const other = makeHarness(RabiscoRoom, { game: "rabisco", storage: { ...saved, drawing: { ...saved.drawing, turn: 2 } } });
    await other.server.onStart!();
    expect(canvas(await other.connect("Bia")).shapes).toEqual([]);
  });

  it("sala que recomeça do zero (o grupo trocou de jogo e voltou) também avisa a folha nova", async () => {
    const t = await drawing();
    await t.say(t.ana, { type: "ink", turn: 1, op: down() });
    (t.server as unknown as { startOver(): void }).startOver();
    for (const c of [t.ana, t.bia]) await t.say(c, { type: "join", name: "x" });
    const before = t.bia.sent.length;
    await t.say(t.ana, { type: "start" });
    expect(t.bia.sent.slice(before).filter((m) => m.type === "canvas")).toEqual([{ type: "canvas", turn: 1, shapes: [] }]);
  });

  it("guarda no máximo uma vez por segundo, mesmo com muitos riscos", async () => {
    vi.useFakeTimers();
    const t = await drawing();
    await vi.advanceTimersByTimeAsync(1100);
    const put = vi.spyOn(t.server.room.storage, "put");
    await t.say(t.ana, { type: "ink", turn: 1, op: down() });
    for (let i = 0; i < 20; i++) await t.say(t.ana, { type: "ink", turn: 1, op: move([i, i]) });
    expect(put).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(put.mock.calls.map(([k]) => k)).toEqual(["drawing"]);
  });
});

describe("a sala", () => {
  it("só o host muda as voltas e o tempo, e começa", async () => {
    const h = makeHarness(RabiscoRoom, { game: "rabisco" });
    const ana = await h.connect("Ana");
    const bia = await h.connect("Bia");
    await h.say(ana, { type: "join", name: "Ana" });
    await h.say(ana, { type: "start" });
    await h.say(bia, { type: "join", name: "Bia" });
    await h.say(bia, { type: "set_seconds", seconds: 120 });
    await h.say(bia, { type: "start" });
    expect([errors(ana), errors(bia)]).toEqual([["not_enough_players"], ["not_host", "not_host"]]);
    await h.say(ana, { type: "set_seconds", seconds: 120 });
    expect(view(bia).seconds).toBe(120);
  });

  it("partida inteira: placar, histórico com prefixo e volta pra sala", async () => {
    vi.useFakeTimers();
    const t = await drawing();
    const people = { Ana: t.ana, Bia: t.bia, Caio: t.caio };
    for (let n = 1; n <= 3; n++) {
      const drawer = view(t.eva).drawerId as keyof typeof people;
      if (n > 1) await t.say(people[drawer], { type: "pick", wordId: view(people[drawer]).card![0].id });
      const word = view(people[drawer]).word!;
      expect(WORDS[word.id].text).toBe(word.text);
      for (const [name, c] of Object.entries(people)) if (name !== drawer) await t.say(c, { type: "guess", text: word.text });
      expect(view(t.eva).phase).toBe("turn_end");
      await vi.advanceTimersByTimeAsync(7000);
    }
    expect(view(t.eva).phase).toBe("game_over");
    const standings = view(t.eva).standings!;
    expect(history).toEqual([{ room_id: "RABISCO:ABCD", winner_name: standings[0].name, players_summary: standings.map((s) => ({ name: s.name, score: s.score })) }]);
    await t.say(t.bia, { type: "rematch" });
    expect([view(t.ana).phase, canvas(t.ana).turn]).toEqual(["lobby", 0]);
  });

  it("estado salvo de outra versão: a sala volta pro começo", async () => {
    const t = await drawing();
    const saved = JSON.parse(JSON.stringify(Object.fromEntries(t.store)));
    saved.state.version = 0;
    const again = makeHarness(RabiscoRoom, { game: "rabisco", storage: saved });
    await again.server.onStart!();
    expect(view(await again.connect("Bia")).phase).toBe("lobby");
  });
});
