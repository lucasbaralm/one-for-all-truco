import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import {
  HOUSE_STOPS,
  MIN_BET,
  RANKS,
  START_CHIPS,
  TIMING,
  type VinteumResult,
  type VinteumState,
  canDouble,
  double,
  hit,
  isNatural,
  nextRound,
  placeBet,
  rankOf,
  returnToLobby,
  setRounds,
  stand,
  startGame,
  suitOf,
  toView,
  total,
  waitingFor,
} from "./engine";
import { card, cards, dealt, lobbyOf } from "./testkit";

const must = (r: VinteumResult): VinteumState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const error = (r: VinteumResult) => (r.ok ? null : r.error);
const rng = () => 0.42;
const P = (s: VinteumState, id: string) => s.players.find((p) => p.id === id)!;

describe("as cartas", () => {
  it("52 cartas, com nome e naipe", () => {
    expect(new Set(Array.from({ length: 52 }, (_, c) => rankOf(c) + suitOf(c))).size).toBe(52);
    expect([rankOf(card("10♥")), suitOf(card("10♥"))]).toEqual(["10", "♥"]);
  });
  it.each([
    ["2 3", 5, false],
    ["J Q", 20, false],
    ["K 10", 20, false],
    ["A 6", 17, true],
    ["A A", 12, true],
    ["A A 9", 21, true],
    ["A K", 21, true],
    ["A 6 10", 17, false],
    ["A A K 9", 21, false],
    ["A 5 5", 21, true],
    ["10 9 5", 24, false],
    ["A A A A", 14, true],
    ["", 0, false],
  ])("%s vale %i (ás valendo 11: %s)", (hand, points, soft) => {
    expect(total(cards(hand))).toEqual({ points, soft });
  });
  it("21 de cara é só com as duas primeiras", () => {
    expect([isNatural(cards("A K")), isNatural(cards("10 A")), isNatural(cards("7 7 7")), isNatural(cards("K Q"))]).toEqual([true, true, false, false]);
    for (const r of RANKS) expect(isNatural(cards(`A ${r}`))).toBe(["10", "J", "Q", "K"].includes(r));
  });
});

describe("apostar", () => {
  const open = (...names: string[]) => must(startGame(lobbyOf(...names), 0));
  it("todo mundo começa com as mesmas fichas, e ninguém joga antes de todos apostarem", () => {
    const s = open("ana", "bia");
    expect(s).toMatchObject({ phase: "betting", round: 1, deadline: TIMING.BET_MS, house: [] });
    expect(s.players.map((p) => p.chips)).toEqual([START_CHIPS, START_CHIPS]);
    const one = must(placeBet(s, "ana", 25, rng, 0));
    expect([one.phase, P(one, "ana").chips, waitingFor(one).map((p) => p.id)]).toEqual(["betting", 75, ["bia"]]);
    const both = must(placeBet(one, "bia", 10, mulberry32(3), 100));
    expect(both.phase).toBe("playing");
    expect(both.players.every((p) => p.cards.length === 2)).toBe(true);
    expect([both.house.length, both.deadline]).toEqual([2, 100 + TIMING.PLAY_MS]);
    // two decks: nothing repeated more than twice
    const all = [...both.deck, ...both.house, ...both.players.flatMap((p) => p.cards)];
    expect(all.length).toBe(104);
    for (let c = 0; c < 52; c++) expect(all.filter((x) => x === c)).toHaveLength(2);
  });
  it("recusa aposta pequena, maior que a pilha, quebrada, repetida ou fora de hora", () => {
    const s = open("ana", "bia");
    for (const n of [0, 4, -5, 101, 10.5, Number.NaN, "10" as unknown as number]) expect([n, error(placeBet(s, "ana", n, rng, 0))]).toEqual([n, "bad_bet"]);
    expect(error(placeBet(must(placeBet(s, "ana", 5, rng, 0)), "ana", 5, rng, 0))).toBe("already_bet");
    expect(error(placeBet(s, "zeca", 5, rng, 0))).toBe("out");
    expect(error(placeBet(dealt({ ana: { cards: "2 3" } }, "9 9"), "ana", 5, rng, 0))).toBe("not_betting");
  });
  it("as últimas fichas sempre valem como aposta, mesmo menos que o mínimo", () => {
    const s = open("ana", "bia");
    const poor = { ...s, players: s.players.map((p) => (p.id === "ana" ? { ...p, chips: 3 } : p)) };
    expect(error(placeBet(poor, "ana", 2, rng, 0))).toBe("bad_bet");
    expect(P(must(placeBet(poor, "ana", 3, rng, 0)), "ana")).toMatchObject({ bet: 3, chips: 0 });
  });
  it("dá pra apostar tudo", () => {
    expect(P(must(placeBet(open("ana", "bia"), "ana", 100, rng, 0)), "ana")).toMatchObject({ bet: 100, chips: 0 });
  });
});

describe("mais uma, parar e dobrar", () => {
  it("mais uma até querer; com 21 ou mais para sozinho", () => {
    let s = dealt({ ana: { cards: "5 6" }, bia: { cards: "10 8" } }, "10 7", "2 8");
    s = must(hit(s, "ana", 0));
    expect([P(s, "ana").cards.length, P(s, "ana").done, s.phase]).toEqual([3, false, "playing"]);
    s = must(hit(s, "ana", 0));
    expect([total(P(s, "ana").cards).points, P(s, "ana").done]).toEqual([21, true]);
    expect(error(hit(s, "ana", 0))).toBe("already_done");
    expect(must(stand(s, "bia", 0)).phase).toBe("result");
  });
  it("cada um no seu tempo: ninguém espera a vez do outro", () => {
    const s = dealt({ ana: { cards: "5 6" }, bia: { cards: "2 3" } }, "10 7", "2 2");
    expect(P(must(hit(s, "bia", 0)), "bia").cards).toHaveLength(3);
    expect(P(must(hit(s, "ana", 0)), "ana").cards).toHaveLength(3);
  });
  it("dobrar: a aposta dobra, vem exatamente uma carta e acabou", () => {
    const s = dealt({ ana: { cards: "5 6", bet: 20, chips: 80 }, bia: { cards: "10 8" } }, "10 7", "9");
    expect(canDouble(P(s, "ana"))).toBe(true);
    expect(P(must(double(s, "ana", 0)), "ana")).toMatchObject({ bet: 40, chips: 60, done: true, doubled: true, cards: [card("5"), card("6"), card("9")] });
  });
  it("não dobra com três cartas nem sem fichas pra isso", () => {
    expect(error(double(dealt({ ana: { cards: "2 3 4" }, bia: { cards: "10 8" } }, "10 7"), "ana", 0))).toBe("cannot_double");
    expect(error(double(dealt({ ana: { cards: "5 6", bet: 50, chips: 49 }, bia: { cards: "10 8" } }, "10 7"), "ana", 0))).toBe("cannot_double");
  });
  it("quem não apostou ou não está na mesa não joga", () => {
    const s = dealt({ ana: { cards: "5 6" }, bia: { cards: "", bet: 0, chips: 0 } }, "10 7");
    expect(error(hit(s, "bia", 0))).toBe("out");
    expect(error(stand(s, "zeca", 0))).toBe("out");
    expect(error(hit(must(startGame(lobbyOf("ana", "bia"), 0)), "ana", 0))).toBe("not_playing");
  });
});

/** One person alone against the house: stands with what they have. */
const against = (mine: string, house: string, deck = "", bet = 10) => must(stand(dealt({ ana: { cards: mine, bet, chips: 100 - bet } }, house, deck), "ana", 0));

describe("a banca", () => {
  it("compra até 17 e para, também com o ás valendo 11", () => {
    expect(against("10 8", "10 2", "4 9").house.map(rankOf)).toEqual(["10", "2", "4", "9"]);
    expect(against("10 8", "10 7", "4").house).toHaveLength(2);
    expect(against("10 8", "A 6", "4").house).toHaveLength(2);
    expect(against("10 8", "A 5", "K K").house.map(rankOf)).toEqual(["A", "5", "K", "K"]);
    for (let seed = 1; seed < 200; seed++) {
      let s = must(startGame(lobbyOf("ana", "bia"), 0));
      for (const id of ["ana", "bia"]) s = must(placeBet(s, id, 5, mulberry32(seed), 0));
      for (const p of waitingFor(s)) s = must(stand(s, p.id, 0));
      expect(s.phase).toBe("result");
      if (s.players.some((p) => !isNatural(p.cards))) expect(total(s.house).points).toBeGreaterThanOrEqual(HOUSE_STOPS);
      expect(s.house.length === 2 || total(s.house.slice(0, -1)).points < HOUSE_STOPS).toBe(true);
    }
  });
  it("só mostra a carta quando não tem mais de quem ganhar (todos estouraram, ou só sobrou 21 de cara)", () => {
    const bust = must(hit(dealt({ ana: { cards: "10 6" } }, "2 3", "K"), "ana", 0));
    expect([bust.phase, bust.house.length, P(bust, "ana").outcome]).toEqual(["result", 2, "bust"]);
    const natural = must(hit(dealt({ ana: { cards: "A K", done: true }, bia: { cards: "10 6" } }, "2 3", "K"), "bia", 0));
    expect([natural.house.length, P(natural, "ana").outcome]).toEqual([2, "natural"]);
  });
  it("o resultado fica na tela o tempo de abrir cada carta e mais um pouco", () => {
    expect(against("10 8", "10 2", "4 9").deadline).toBe(3 * TIMING.HOUSE_CARD_MS + TIMING.RESULT_MS);
  });
});

describe("quanto paga", () => {
  it.each([
    ["ganhou no número", "10 9", "10 8", "", "win", 10],
    ["a banca estourou", "10 2", "10 6", "K", "win", 10],
    ["empatou", "10 8", "9 9", "", "push", 0],
    ["perdeu", "10 7", "10 8", "", "lose", -10],
    ["21 de cara paga 3 por 2", "A K", "10 8", "", "natural", 15],
    ["21 de cara contra 21 de cara empata", "A K", "Q A", "", "push", 0],
    ["21 de cara ganha do 21 comprado", "A K", "7 7", "7", "natural", 15],
    ["21 comprado perde pro 21 de cara da banca", "7 7 7", "A K", "", "lose", -10],
    ["21 comprado empata com 21 comprado", "7 7 7", "6 5", "10", "push", 0],
  ])("%s", (_name, mine, house, deck, outcome, gain) => {
    const p = P(against(mine, house, deck), "ana");
    expect(p).toMatchObject({ outcome, gain, chips: 100 + gain, bet: 10 });
  });
  it("com aposta ímpar o 21 de cara arredonda a favor de quem joga", () => {
    expect(P(against("A K", "10 8", "", 5), "ana")).toMatchObject({ gain: 8, chips: 108 });
    expect(P(against("A K", "10 8", "", 1), "ana").gain).toBe(2);
  });
  it("dobrar vale o dobro pros dois lados", () => {
    const s = (house: string) => P(must(double(dealt({ ana: { cards: "5 6", bet: 20, chips: 80 } }, house, "9"), "ana", 0)), "ana");
    expect(s("10 9")).toMatchObject({ outcome: "win", gain: 40, chips: 140 });
    expect(s("A K")).toMatchObject({ outcome: "lose", gain: -40, chips: 60 });
  });
  it("quem estoura perde mesmo se a banca estourar com os outros", () => {
    const s = must(stand(must(hit(dealt({ ana: { cards: "10 6" }, bia: { cards: "10 2" } }, "10 6", "K K"), "ana", 0)), "bia", 0));
    expect([P(s, "ana").outcome, P(s, "bia").outcome, total(s.house).points]).toEqual(["bust", "win", 26]);
  });
  it("conta as vitórias, os 21 de cara e a maior pilha", () => {
    expect(P(against("A K", "10 8", "", 50), "ana")).toMatchObject({ won: 1, naturals: 1, peak: 175 });
    expect(P(against("10 7", "10 8", "", 50), "ana")).toMatchObject({ won: 0, naturals: 0, peak: 100 });
  });
});

describe("as rodadas e o fim", () => {
  it("quem zera sai, com a rodada anotada, e os outros seguem", () => {
    let s = dealt({ ana: { cards: "10 7", bet: 100, chips: 0 }, bia: { cards: "10 9" }, caio: { cards: "10 9" } }, "10 8");
    for (const id of ["ana", "bia", "caio"]) s = must(stand(s, id, 0));
    expect(P(s, "ana")).toMatchObject({ chips: 0, outAt: 1 });
    expect(s.events).toContainEqual({ t: "broke", p: "ana" });
    s = must(nextRound(s, 1000));
    expect(s).toMatchObject({ phase: "betting", round: 2, house: [], deadline: 1000 + TIMING.BET_MS });
    expect(waitingFor(s).map((p) => p.id)).toEqual(["bia", "caio"]);
    expect(P(s, "bia")).toMatchObject({ bet: 0, cards: [], outcome: null, gain: 0, done: false });
    expect(error(placeBet(s, "ana", 0, rng, 0))).toBe("out");
  });
  it("acaba quando sobra um, sem jogar as rodadas que faltam", () => {
    let s = dealt({ ana: { cards: "10 7", bet: 100, chips: 0 }, bia: { cards: "10 9" } }, "10 8");
    for (const id of ["ana", "bia"]) s = must(stand(s, id, 0));
    s = must(nextRound(s, 0));
    expect([s.phase, s.winnerId, s.standings!.map((x) => x.playerId)]).toEqual(["game_over", "bia", ["bia", "ana"]]);
  });
  it("todos quebram na mesma rodada: vale quem ganhou mais rodadas, e depois a maior pilha", () => {
    const broke = (a: object, b: object) => {
      let s = dealt({ ana: { cards: "10 7", bet: 50, chips: 0 }, bia: { cards: "10 7", bet: 50, chips: 0 } }, "10 8");
      s = { ...s, players: [{ ...s.players[0], ...a }, { ...s.players[1], ...b }] };
      for (const id of ["ana", "bia"]) s = must(stand(s, id, 0));
      return must(nextRound(s, 0));
    };
    expect(broke({ won: 1 }, { won: 2 })).toMatchObject({ phase: "game_over", winnerId: "bia" });
    expect(broke({ won: 2, peak: 180 }, { won: 2, peak: 150 }).winnerId).toBe("ana");
    expect(broke({}, {}).standings!.map((x) => x.chips)).toEqual([0, 0]);
  });
  it("quem quebrou mais tarde fica na frente de quem quebrou antes", () => {
    let s = dealt({ ana: { cards: "", bet: 0, chips: 0 }, bia: { cards: "10 7", bet: 40, chips: 0 }, caio: { cards: "10 9" } }, "10 8");
    s = { ...s, round: 4, players: s.players.map((p) => (p.id === "ana" ? { ...p, outAt: 2 } : p)) };
    for (const id of ["bia", "caio"]) s = must(stand(s, id, 0));
    expect(must(nextRound(s, 0)).standings!.map((x) => [x.playerId, x.outAt])).toEqual([["caio", 0], ["bia", 4], ["ana", 2]]);
  });
  it("na última rodada acaba, e ganha quem tem mais fichas", () => {
    let s: VinteumState = { ...dealt({ ana: { cards: "10 7", chips: 200 }, bia: { cards: "10 9" } }, "10 8"), rounds: 5, round: 5 };
    for (const id of ["ana", "bia"]) s = must(stand(s, id, 0));
    s = must(nextRound(s, 0));
    expect([s.phase, s.winnerId, s.standings!.map((x) => x.chips)]).toEqual(["game_over", "ana", [200, 110]]);
    expect(error(nextRound(s, 0))).toBe("not_now");
  });
  it("a revanche começa do zero: nada passa de uma partida pra outra", () => {
    let s: VinteumState = { ...dealt({ ana: { cards: "10 9", chips: 200 }, bia: { cards: "10 9" } }, "10 8"), rounds: 5, round: 5 };
    for (const id of ["ana", "bia"]) s = must(stand(s, id, 0));
    s = must(nextRound(s, 0));
    s = returnToLobby({ ...s, players: s.players.map((p) => (p.id === "bia" ? { ...p, connected: false } : p)) });
    expect(s).toMatchObject({ phase: "lobby", rounds: 5, gameNumber: 1, winnerId: null });
    expect(s.players).toHaveLength(1);
    expect(s.players[0]).toMatchObject({ id: "ana", chips: START_CHIPS, won: 0, naturals: 0, peak: START_CHIPS, outAt: 0 });
  });
  it("rodadas: só as da lista, e só na sala de espera", () => {
    expect(must(setRounds(lobbyOf("ana"), 12)).rounds).toBe(12);
    expect(error(setRounds(lobbyOf("ana"), 7))).toBe("bad_rounds");
    expect(error(setRounds(must(startGame(lobbyOf("ana", "bia"), 0)), 5))).toBe("not_in_lobby");
  });
});

describe("o que cada um vê", () => {
  it("a segunda carta da banca só aparece no resultado, e o baralho nunca", () => {
    const s = dealt({ ana: { cards: "5 6" }, bia: { cards: "10 8" } }, "10 7", "9");
    for (const who of ["ana", "bia", null]) {
      const v = toView(s, who);
      expect(v.house).toEqual([card("10"), null]);
      expect(JSON.stringify(v)).not.toContain('"deck"');
      expect(v.players.map((p) => p.cards)).toEqual(s.players.map((p) => p.cards));
    }
    let end = s;
    for (const id of ["ana", "bia"]) end = must(stand(end, id, 0));
    expect(toView(end, null).house.map((c) => rankOf(c!))).toEqual(["10", "7"]);
  });
  it("canDouble é só pra quem está jogando", () => {
    const s = dealt({ ana: { cards: "5 6" }, bia: { cards: "10 8", done: true } }, "10 7");
    expect([toView(s, "ana").canDouble, toView(s, "bia").canDouble, toView(s, null).canDouble]).toEqual([true, false, false]);
  });
  it("a aposta mínima cabe nas fichas do começo", () => {
    expect(MIN_BET).toBeLessThan(START_CHIPS);
  });
});
