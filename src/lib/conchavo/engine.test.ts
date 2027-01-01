import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { ACTION_KINDS, CHARS, DECK, MUST_SCANDAL, RANSOM, SCANDAL_COST, charOf } from "./cards";
import {
  ConchavoState,
  MAX_PLAYERS,
  actionsFor,
  addBot,
  answerRansom,
  blockersFor,
  canDoubt,
  chooseLoss,
  createLobby,
  declare,
  joinLobby,
  playerOf,
  removePlayer,
  reply,
  returnCard,
  returnToLobby,
  setBotLevel,
  setPlayerConnected,
  startGame,
  toView,
  waitingFor,
} from "./engine";
import { card, ctx, errorOf, good, table } from "./testing";
import { TIMING } from "./timing";

const act = (s: ConchavoState, id: string, action: (typeof ACTION_KINDS)[number], target: string | null = null) => good(declare(s, id, action, target, ctx()));
const pass = (s: ConchavoState, id: string) => good(reply(s, id, s.stepNo, { answer: "pass" }, ctx()));
const passAll = (s: ConchavoState) => waitingFor(s).reduce((cur, id) => (cur.stepNo === s.stepNo ? pass(cur, id) : cur), s);
const doubt = (s: ConchavoState, id: string) => good(reply(s, id, s.stepNo, { answer: "doubt" }, ctx()));
const block = (s: ConchavoState, id: string, char: (typeof CHARS)[number]) => good(reply(s, id, s.stepNo, { answer: "block", char }, ctx()));
const coins = (s: ConchavoState) => Object.fromEntries(s.players.map((p) => [p.id, p.coins]));
const allies = (s: ConchavoState) => Object.fromEntries(s.players.map((p) => [p.id, p.hand.length]));

const ANA = { hand: [card("sanfoneiro"), card("boiadeiro")] };
const BIA = { hand: [card("fofoqueira"), card("delegada")] };
const CAIO = { hand: [card("trambiqueiro"), card("benzedeira")] };
const three = (over: { ana?: number; bia?: number; caio?: number } = {}) => table({ ana: { ...ANA, coins: over.ana ?? 2 }, bia: { ...BIA, coins: over.bia ?? 2 }, caio: { ...CAIO, coins: over.caio ?? 2 } });

describe("sala", () => {
  it("entra, reentra, enche com 6, e o host passa pra outra pessoa (nunca pra um bot)", () => {
    let s = good(joinLobby(createLobby(), { id: "ana", name: "Ana" }));
    s = good(addBot(s, "easy"));
    s = good(joinLobby(s, { id: "bia", name: "Bia" }));
    expect(s.hostId).toBe("ana");
    expect(removePlayer(s, "ana").hostId).toBe("bia");
    expect(good(joinLobby(s, { id: "ana", name: "Aninha" })).players[0].name).toBe("Aninha");
    while (s.players.length < MAX_PLAYERS) s = good(addBot(s, "hard"));
    expect(new Set(s.players.map((p) => p.id)).size).toBe(6);
    expect(errorOf(addBot(s, "hard"))).toBe("room_full");
    expect(errorOf(joinLobby(s, { id: "x", name: "X" }))).toBe("room_full");
    expect(good(setBotLevel(s, "bot:1", "hard")).players.find((p) => p.id === "bot:1")!.bot).toBe("hard");
    expect(errorOf(setBotLevel(s, "ana", "hard"))).toBe("not_a_bot");
    expect(errorOf(addBot(s, "deus" as never))).toBe("bad_level");
  });

  it("começa com 2 aliados e 2 moedas pra cada um, 18 cartas no total", () => {
    let s = createLobby();
    expect(errorOf(startGame(s, ctx()))).toBe("not_enough_players");
    for (const id of ["ana", "bia", "caio"]) s = good(joinLobby(s, { id, name: id }));
    s = good(startGame(s, { rng: mulberry32(4), now: 1000 }));
    expect(s.players.every((p) => p.hand.length === 2 && p.coins === 2 && p.lost.length === 0)).toBe(true);
    expect([...s.deck, ...s.players.flatMap((p) => p.hand)].sort((a, b) => a - b)).toEqual([...DECK]);
    expect(s.deadline).toBe(1000 + TIMING.ACTION_MS);
    expect(s.events).toEqual([{ t: "start", p: s.turn }]);
    expect(errorOf(startGame(s, ctx()))).toBe("not_in_lobby");
    expect(errorOf(joinLobby(s, { id: "x", name: "X" }))).toBe("game_in_progress");
  });

  it("sair no meio só desconecta; a revanche leva quem ficou e os bots", () => {
    const s = removePlayer(three(), "bia");
    expect(s.players).toHaveLength(3);
    expect(playerOf(s, "bia")!.connected).toBe(false);
    expect(setPlayerConnected(s, "bia", false)).toBe(s);
    const lobby = returnToLobby(s);
    expect(lobby.players.map((p) => [p.id, p.hand.length, p.coins])).toEqual([["ana", 0, 0], ["caio", 0, 0]]);
    expect(lobby.phase).toBe("lobby");
  });
});

describe("a vez", () => {
  it("só quem está na vez age, com moedas e alvo válidos", () => {
    const s = three();
    expect(errorOf(declare(s, "bia", "bico", null, ctx()))).toBe("not_your_turn");
    expect(errorOf(declare(s, "ana", "escandalo", "bia", ctx()))).toBe("no_coins");
    expect(errorOf(declare(s, "ana", "boiada", "bia", ctx()))).toBe("no_coins");
    expect(errorOf(declare(s, "ana", "dormir" as never, null, ctx()))).toBe("bad_action");
    expect(errorOf(declare(s, "ana", "espiar", null, ctx()))).toBe("bad_target");
    expect(errorOf(declare(s, "ana", "espiar", "ana", ctx()))).toBe("bad_target");
    expect(errorOf(declare(s, "ana", "bico", "bia", ctx()))).toBe("bad_target");
    expect(actionsFor(s, "bia")).toEqual([]);
    expect(errorOf(declare(act(s, "ana", "chapeu"), "ana", "bico", null, ctx()))).toBe("not_now");
  });

  it("trambique precisa de um rival com moeda, e multa de um com 2 ou mais", () => {
    const s = three({ bia: 0, caio: 1 });
    const of = (a: string) => actionsFor(s, "ana").find((o) => o.action === a)!;
    expect(of("trambique").targets).toEqual(["caio"]);
    expect(of("multa")).toMatchObject({ enabled: false, targets: [] });
    expect(errorOf(declare(s, "ana", "multa", "caio", ctx()))).toBe("no_target");
  });

  it("com 11 moedas ou mais, só o escândalo", () => {
    const s = three({ ana: MUST_SCANDAL });
    expect(actionsFor(s, "ana").filter((o) => o.enabled).map((o) => o.action)).toEqual(["escandalo"]);
    expect(errorOf(declare(s, "ana", "bico", null, ctx()))).toBe("must_scandal");
  });

  it("bico: +1, sem conversa, e a vez passa pro próximo vivo", () => {
    const s = act(table({ ana: ANA, bia: { hand: [], lost: BIA.hand }, caio: CAIO }), "ana", "bico");
    expect(coins(s).ana).toBe(3);
    expect(s.turn).toBe("caio");
    expect(s.step.k).toBe("action");
  });
});

describe("o que cada ação faz quando todo mundo deixa", () => {
  it("vaquinha: +2; ninguém duvida, mas todos podem barrar", () => {
    const s = act(three(), "ana", "vaquinha");
    expect(s.step).toEqual({ k: "react", doubt: false, waiting: ["bia", "caio"] });
    expect(canDoubt(s, "bia")).toBe(false);
    expect(blockersFor(s, "caio")).toEqual(["delegada"]);
    expect(errorOf(reply(s, "bia", s.stepNo, { answer: "doubt" }, ctx()))).toBe("cannot_doubt");
    expect(coins(passAll(s))).toEqual({ ana: 4, bia: 2, caio: 2 });
  });

  it("chapéu: 1 moeda dos 2 rivais mais ricos e 1 da festa; quem não tem nada não paga", () => {
    const four = table({ ana: ANA, bia: { ...BIA, coins: 1 }, caio: { ...CAIO, coins: 5 }, duda: { hand: [card("delegada", 1), card("delegada", 2)], coins: 3 } });
    expect(coins(passAll(act(four, "ana", "chapeu")))).toEqual({ ana: 5, bia: 1, caio: 4, duda: 2 });
    expect(coins(passAll(act(three({ bia: 0, caio: 0 }), "ana", "chapeu")))).toEqual({ ana: 3, bia: 0, caio: 0 });
  });

  it("espiar: +1 moeda, e a carta vista fica só com quem viu", () => {
    const s = passAll(act(three(), "ana", "espiar", "bia"));
    expect(coins(s).ana).toBe(3);
    expect(s.peeks).toEqual([{ by: "ana", of: "bia", card: BIA.hand[0] }]);
  });

  it("trambique: leva 2, ou o que tiver", () => {
    expect(coins(passAll(act(three(), "ana", "trambique", "bia")))).toEqual({ ana: 4, bia: 0, caio: 2 });
    expect(coins(passAll(act(three({ bia: 1 }), "ana", "trambique", "bia")))).toEqual({ ana: 3, bia: 0, caio: 2 });
  });

  it("multa: o alvo perde metade (arredonda pra baixo) e quem multou fica com 1", () => {
    expect(coins(passAll(act(three({ bia: 7 }), "ana", "multa", "bia")))).toEqual({ ana: 3, bia: 4, caio: 2 });
  });

  it("escândalo: paga 8, ninguém segura, e o alvo escolhe quem sai", () => {
    let s = act(three({ ana: 9 }), "ana", "escandalo", "bia");
    expect(coins(s).ana).toBe(9 - SCANDAL_COST);
    expect(s.step).toMatchObject({ k: "lose", who: "bia", why: "escandalo" });
    expect(errorOf(chooseLoss(s, "ana", BIA.hand[0], ctx()))).toBe("not_your_call");
    expect(errorOf(chooseLoss(s, "bia", ANA.hand[0], ctx()))).toBe("bad_card");
    s = good(chooseLoss(s, "bia", card("delegada"), ctx()));
    expect(playerOf(s, "bia")).toMatchObject({ hand: [card("fofoqueira")], lost: [card("delegada")] });
    expect(s.stats.ana.hits).toBe(1);
    expect(s.turn).toBe("bia");
    expect(errorOf(chooseLoss(s, "bia", card("fofoqueira"), ctx()))).toBe("not_now");
  });

  it("boiada: paga 3; com menos de 5 moedas o alvo perde um aliado", () => {
    const s = passAll(act(three({ ana: 3 }), "ana", "boiada", "bia"));
    expect(coins(s).ana).toBe(0);
    expect(s.step).toMatchObject({ k: "lose", who: "bia", why: "boiada" });
  });

  it("boiada contra quem tem 5: paga pra desviar, ou perde", () => {
    const s = passAll(act(three({ ana: 3, bia: 6 }), "ana", "boiada", "bia"));
    expect(s.step).toEqual({ k: "ransom", who: "bia" });
    expect(errorOf(answerRansom(s, "caio", true, ctx()))).toBe("not_your_call");
    const paid = good(answerRansom(s, "bia", true, ctx()));
    expect([coins(paid).bia, allies(paid).bia, paid.turn]).toEqual([6 - RANSOM, 2, "bia"]);
    expect(good(answerRansom(s, "bia", false, ctx())).step).toMatchObject({ k: "lose", who: "bia", why: "boiada" });
    expect(errorOf(answerRansom(paid, "bia", true, ctx()))).toBe("not_now");
  });

  it("benzer: compra 1 e devolve 1, a nova ou uma da mão", () => {
    const start = table({ ana: { hand: [card("benzedeira", 1), card("boiadeiro")] }, bia: BIA, caio: CAIO });
    const s = passAll(act(start, "ana", "benzer"));
    if (s.step.k !== "swap") throw new Error("esperava a troca");
    const { drawn } = s.step;
    expect(s.deck).not.toContain(drawn);
    expect(errorOf(returnCard(s, "bia", drawn, ctx()))).toBe("not_your_call");
    expect(errorOf(returnCard(s, "ana", BIA.hand[0], ctx()))).toBe("bad_card");
    const kept = good(returnCard(s, "ana", drawn, ctx()));
    expect(playerOf(kept, "ana")!.hand).toEqual([card("benzedeira", 1), card("boiadeiro")]);
    const swapped = good(returnCard(s, "ana", card("boiadeiro"), ctx()));
    expect(playerOf(swapped, "ana")!.hand).toEqual([card("benzedeira", 1), drawn]);
    expect(swapped.deck).toContain(card("boiadeiro"));
    expect(errorOf(returnCard(swapped, "ana", drawn, ctx()))).toBe("not_now");
  });
});

describe("duvidar da ação", () => {
  it("era mentira: quem mentiu perde um aliado, a ação não acontece e o que pagou volta", () => {
    const start = table({ ana: { hand: [card("sanfoneiro"), card("delegada", 1)], coins: 3 }, bia: BIA, caio: CAIO });
    let s = doubt(act(start, "ana", "boiada", "caio"), "bia");
    expect(s.events).toEqual([{ t: "doubt", by: "bia", of: "ana", char: "boiadeiro", proven: false }]);
    expect(s.step).toMatchObject({ k: "lose", who: "ana", why: "bluff" });
    s = good(chooseLoss(s, "ana", card("sanfoneiro"), ctx()));
    expect(coins(s).ana).toBe(3);
    expect(allies(s)).toEqual({ ana: 1, bia: 2, caio: 2 });
    expect(s.turn).toBe("bia");
    expect(s.stats).toMatchObject({ ana: { bluffs: 1, caught: 1 }, bia: { rightDoubts: 1 } });
  });

  it("era verdade: quem duvidou perde, a carta mostrada é trocada, e a ação segue", () => {
    let s = doubt(act(three(), "ana", "chapeu"), "bia");
    expect(playerOf(s, "ana")!.hand).toHaveLength(2);
    expect(playerOf(s, "ana")!.hand).toContain(card("boiadeiro"));
    expect(s.step).toMatchObject({ k: "lose", who: "bia", why: "wrong_doubt" });
    s = good(chooseLoss(s, "bia", card("fofoqueira"), ctx()));
    expect(coins(s)).toEqual({ ana: 5, bia: 1, caio: 1 });
    expect(s.stats.bia.wrongDoubts).toBe(1);
    expect(s.stats.ana?.bluffs ?? 0).toBe(0);
  });

  it("provada a ação, o alvo ainda pode barrar, e essa segunda janela não tem dúvida", () => {
    const start = table({ ana: { hand: [card("trambiqueiro", 1), card("boiadeiro")] }, bia: BIA, caio: CAIO });
    let s = doubt(act(start, "ana", "trambique", "bia"), "caio");
    s = good(chooseLoss(s, "caio", card("benzedeira"), ctx()));
    expect(s.step).toEqual({ k: "react", doubt: false, waiting: ["bia"] });
    expect(blockersFor(s, "bia")).toEqual(["fofoqueira", "delegada"]);
    s = passAll(block(s, "bia", "delegada"));
    expect(coins(s)).toEqual({ ana: 2, bia: 2, caio: 2 });
    expect(s.turn).toBe("bia");
  });

  it("o alvo duvidou errado e caiu: não sobra ninguém pra atingir, e a vez anda", () => {
    const start = table({ ana: { hand: [card("trambiqueiro", 1), card("boiadeiro")] }, bia: { hand: [card("fofoqueira")], lost: [card("delegada")], coins: 4 }, caio: CAIO });
    const s = doubt(act(start, "ana", "trambique", "bia"), "bia");
    expect(playerOf(s, "bia")).toMatchObject({ hand: [], coins: 0 });
    expect(coins(s).ana).toBe(2);
    expect(s.turn).toBe("caio");
  });
});

describe("barrar", () => {
  it("cada ação só para com os personagens certos, e só pelo alvo (menos a vaquinha)", () => {
    const s = act(three(), "ana", "trambique", "bia");
    expect(blockersFor(s, "caio")).toEqual([]);
    expect(errorOf(reply(s, "caio", s.stepNo, { answer: "block", char: "delegada" }, ctx()))).toBe("cannot_block");
    expect(errorOf(reply(s, "bia", s.stepNo, { answer: "block", char: "benzedeira" }, ctx()))).toBe("cannot_block");
    expect(blockersFor(act(three({ bia: 4 }), "ana", "multa", "bia"), "bia")).toEqual(["trambiqueiro"]);
    expect(blockersFor(act(three({ ana: 3 }), "ana", "boiada", "bia"), "bia")).toEqual(["benzedeira"]);
    expect(blockersFor(act(three(), "ana", "espiar", "bia"), "bia")).toEqual([]);
    expect(blockersFor(act(three(), "ana", "chapeu"), "bia")).toEqual([]);
  });

  it("ninguém duvida: a ação para, e o que pagou não volta", () => {
    let s = block(act(three({ ana: 3 }), "ana", "boiada", "bia"), "bia", "benzedeira");
    expect(s.step).toEqual({ k: "block", waiting: ["caio", "ana"] });
    s = passAll(s);
    expect(s.events).toEqual([{ t: "blocked", p: "bia", action: "boiada", actor: "ana" }]);
    expect([coins(s).ana, allies(s).bia]).toEqual([0, 2]);
  });

  it("a barrada era mentira: quem barrou perde e a ação acontece", () => {
    let s = block(act(three(), "ana", "vaquinha"), "caio", "delegada");
    s = doubt(s, "ana");
    expect(s.step).toMatchObject({ k: "lose", who: "caio", why: "bluff" });
    s = good(chooseLoss(s, "caio", card("trambiqueiro"), ctx()));
    expect(coins(s).ana).toBe(4);
    expect(s.stats).toMatchObject({ caio: { bluffs: 1, caught: 1 }, ana: { rightDoubts: 1 } });
  });

  it("a barrada era verdade: quem duvidou perde e a ação para", () => {
    let s = block(act(three(), "ana", "trambique", "bia"), "bia", "delegada");
    s = doubt(s, "caio");
    expect(playerOf(s, "bia")!.hand).toContain(card("fofoqueira"));
    s = good(chooseLoss(s, "caio", card("benzedeira"), ctx()));
    expect(coins(s)).toEqual({ ana: 2, bia: 2, caio: 2 });
    expect(allies(s)).toEqual({ ana: 2, bia: 2, caio: 1 });
    expect(s.turn).toBe("bia");
  });

  it("perder os dois na mesma jogada: barrou mentindo a boiada com um aliado só", () => {
    const start = table({ ana: { ...ANA, coins: 3 }, bia: { hand: [card("fofoqueira")], lost: [card("delegada")] }, caio: CAIO });
    const s = doubt(block(act(start, "ana", "boiada", "bia"), "bia", "benzedeira"), "ana");
    expect(allies(s)).toEqual({ ana: 2, bia: 0, caio: 2 });
    expect(s.turn).toBe("caio");
  });
});

describe("cliques atrasados", () => {
  it("a resposta carrega o número da decisão: a de antes não vale na seguinte", () => {
    const s = act(three(), "ana", "trambique", "bia");
    const next = block(s, "bia", "delegada");
    expect(errorOf(reply(next, "caio", s.stepNo, { answer: "doubt" }, ctx()))).toBe("too_late");
    expect(errorOf(reply(three(), "bia", 1, { answer: "pass" }, ctx()))).toBe("too_late");
  });
  it("deixar passar não gasta uma decisão nova, e não dá pra responder duas vezes", () => {
    const s = act(three(), "ana", "chapeu");
    const one = pass(s, "bia");
    expect([one.stepNo, one.deadline, one.eventSeq]).toEqual([s.stepNo, s.deadline, s.eventSeq]);
    expect(errorOf(reply(one, "bia", one.stepNo, { answer: "doubt" }, ctx()))).toBe("not_your_call");
    expect(errorOf(reply(s, "ana", s.stepNo, { answer: "doubt" }, ctx()))).toBe("not_your_call");
  });
});

describe("fim", () => {
  it("o último com aliado vence; a colocação é a ordem inversa das quedas", () => {
    const start = table({ ana: { ...ANA, coins: 8 }, bia: { hand: [card("fofoqueira")], lost: [card("delegada")] }, caio: { hand: [], lost: CAIO.hand } }, { fallen: ["caio"] });
    const s = act(start, "ana", "escandalo", "bia");
    expect(s.phase).toBe("game_over");
    expect(s.winnerId).toBe("ana");
    expect(s.standings!.map((x) => [x.playerId, x.place, x.allies])).toEqual([["ana", 1, 2], ["bia", 2, 0], ["caio", 3, 0]]);
    expect(waitingFor(s)).toEqual([]);
    expect(actionsFor(s, "ana")).toEqual([]);
  });
});

describe("quem viu o quê", () => {
  it("a espiada some quando o dono pode ter trocado de carta, ou a carta saiu", () => {
    const peeked = { ...three(), peeks: [{ by: "caio", of: "ana", card: card("sanfoneiro") }] };
    expect(doubt(act(peeked, "ana", "chapeu"), "bia").peeks).toEqual([]);
    const onBia = { ...three({ ana: 8 }), peeks: [{ by: "caio", of: "bia", card: card("delegada") }] };
    const lose = act(onBia, "ana", "escandalo", "bia");
    expect(good(chooseLoss(lose, "bia", card("delegada"), ctx())).peeks).toEqual([]);
    expect(good(chooseLoss(lose, "bia", card("fofoqueira"), ctx())).peeks).toHaveLength(1);
    const blessed = { ...table({ ana: { hand: [card("benzedeira", 1), card("boiadeiro")] }, bia: BIA }), peeks: [{ by: "bia", of: "ana", card: card("boiadeiro") }] };
    const swap = passAll(act(blessed, "ana", "benzer"));
    if (swap.step.k !== "swap") throw new Error("esperava a troca");
    expect(good(returnCard(swap, "ana", swap.step.drawn, ctx())).peeks).toEqual([]);
  });

  it("toView: cada um vê só os próprios aliados, a própria compra e as próprias espiadas", () => {
    const s = passAll(act(three(), "ana", "espiar", "bia"));
    const [ana, bia, caio, out] = ["ana", "bia", "caio", null].map((v) => toView(s, v));
    expect(ana.hand.map((c) => c.card)).toEqual(ANA.hand);
    expect(out.hand).toEqual([]);
    expect(ana.peeks).toEqual([{ of: "bia", char: "fofoqueira" }]);
    expect(caio.peeks).toEqual([]);
    const seen = (v: typeof ana) => v.events.find((e) => e.t === "peek");
    expect([ana, bia, caio, out].map((v) => (seen(v) as { char: string | null }).char)).toEqual(["fofoqueira", "fofoqueira", null, null]);
    for (const v of [ana, bia, caio, out]) {
      expect(v.players.every((p) => p.hand === null)).toBe(true);
      expect(Object.keys(v)).not.toContain("deck");
      expect(Object.keys(v)).not.toContain("stats");
    }
    const swap = passAll(act(table({ ana: { hand: [card("benzedeira", 1), card("boiadeiro")] }, bia: BIA }), "ana", "benzer"));
    expect(toView(swap, "ana").drawn).not.toBeNull();
    expect(toView(swap, "bia").drawn).toBeNull();
    expect(JSON.stringify(toView(swap, "bia"))).not.toContain("drawn\":{");
    expect(toView(swap, "bia").step).toEqual({ k: "swap", who: "ana" });
  });

  it("no fim todas as mãos aparecem", () => {
    const s = act(table({ ana: { ...ANA, coins: 8 }, bia: { hand: [card("fofoqueira")], lost: [card("delegada")] } }), "ana", "escandalo", "bia");
    expect(toView(s, null).players[0].hand).toEqual(ANA.hand.map(charOf));
  });
});
