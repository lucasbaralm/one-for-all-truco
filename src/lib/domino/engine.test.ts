import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import {
  DominoState,
  FINISH_POINTS,
  addBot,
  canStart,
  drawTiles,
  endsOf,
  finishOf,
  isBlocked,
  joinLobby,
  legalMoves,
  needsSideChoice,
  nextHand,
  openingOf,
  passTurn,
  playTile,
  removePlayer,
  returnToLobby,
  setTarget,
  sideOf,
  startGame,
  swapSeats,
  toView,
} from "./engine";
import { DOUBLE_SIX, TILES, TILE_COUNT, isDouble, pipsOf, tileId, tileKey } from "./tiles";
import { T, allTiles, game, lobby, must } from "./testKit";

describe("as 28 pedras", () => {
  it("do 0-0 ao 6-6, sem repetir, com a e b em ordem", () => {
    expect(TILE_COUNT).toBe(28);
    expect(new Set(TILES.map(tileKeyOf)).size).toBe(28);
    expect(TILES.filter((t) => t.a === t.b)).toHaveLength(7);
    expect(TILES.every((t) => t.a <= t.b)).toBe(true);
    expect(tileKey(tileId(6, 3))).toBe("3-6");
    expect(tileId(3, 6)).toBe(tileId(6, 3));
    expect(pipsOf(DOUBLE_SIX)).toBe(12);
  });
});

function tileKeyOf(t: { a: number; b: number }) {
  return `${t.a}-${t.b}`;
}

describe("lobby", () => {
  it("de 2 a 4 jogadores; o quinto não entra; quem entra depois de começar assiste", () => {
    let s = lobby(["a"]);
    expect(canStart(s)).toBe(false);
    s = must(addBot(s, "easy")).state;
    expect(canStart(s)).toBe(true);
    s = must(addBot(s, "hard")).state;
    s = must(joinLobby(s, { id: "d", name: "D" })).state;
    expect(joinLobby(s, { id: "e", name: "E" })).toEqual({ ok: false, error: "room_full" });
    expect(addBot(s, "easy")).toEqual({ ok: false, error: "room_full" });
    const started = must(startGame(s, mulberry32(1))).state;
    expect(joinLobby(started, { id: "e", name: "E" })).toEqual({ ok: false, error: "game_in_progress" });
  });

  it("alvo da partida: 3, 6 (padrão) ou 10", () => {
    const s = lobby(["a", "b"]);
    expect(s.target).toBe(6);
    expect(must(setTarget(s, 10)).state.target).toBe(10);
    expect(setTarget(s, 7)).toEqual({ ok: false, error: "bad_target" });
  });

  it("trocar de lugar muda as duplas (0+2 contra 1+3)", () => {
    const s = lobby(["a", "b", "c", "d"]);
    expect(s.players.map((p, i) => sideOf(4, i))).toEqual([0, 1, 0, 1]);
    const swapped = must(swapSeats(s, "b", "c")).state;
    expect(swapped.players.map((p) => p.id)).toEqual(["a", "c", "b", "d"]); // now a+b against c+d
    expect(swapSeats(s, "a", "a")).toEqual({ ok: false, error: "not_in_room" });
    expect(swapSeats(s, "a", "zz")).toEqual({ ok: false, error: "not_in_room" });
  });

  it("sair do lobby tira da sala e passa o host; na partida só desconecta", () => {
    const s = lobby(["a", "b"]);
    const left = removePlayer(s, "a");
    expect(left.players.map((p) => p.id)).toEqual(["b"]);
    expect(left.hostId).toBe("b");
    const started = must(startGame(s, mulberry32(2))).state;
    expect(removePlayer(started, "a").players.find((p) => p.id === "a")!.connected).toBe(false);
  });
});

describe("começo da partida", () => {
  it("4 jogadores: 7 pedras pra cada, nada no dorme, e quem tem a carroça de sena começa com ela", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = must(startGame(lobby(["a", "b", "c", "d"]), mulberry32(seed))).state;
      expect(s.players.every((p) => p.hand.length === 7)).toBe(true);
      expect(s.boneyard).toHaveLength(0);
      expect(s.players[s.turn].hand).toContain(DOUBLE_SIX);
      expect(s.opening).toBe(DOUBLE_SIX);
      expect(legalMoves(s, s.players[s.turn].id)).toEqual([{ tile: DOUBLE_SIX, sides: ["right"] }]);
      expect(s.scores).toEqual([0, 0]);
    }
  });

  it("2 e 3 jogadores: 7 pra cada, o resto dorme (14 e 7)", () => {
    expect(must(startGame(lobby(["a", "b"]), mulberry32(1))).state.boneyard).toHaveLength(14);
    expect(must(startGame(lobby(["a", "b", "c"]), mulberry32(1))).state.boneyard).toHaveLength(7);
    expect(must(startGame(lobby(["a", "b", "c"]), mulberry32(1))).state.scores).toEqual([0, 0, 0]);
  });

  it("2 e 3 jogadores: sena no dorme → a maior carroça da mesa; nenhuma carroça → a pedra mais pesada", () => {
    let sawDouble = false;
    for (let seed = 1; seed <= 300; seed++) {
      const n = 2 + (seed % 2);
      const s = must(startGame(lobby(["a", "b", "c"].slice(0, n)), mulberry32(seed))).state;
      const hands = s.players.map((p) => p.hand);
      const all = hands.flat();
      const starter = s.players[s.turn];
      expect(starter.hand).toContain(s.opening);
      if (all.includes(DOUBLE_SIX)) expect(s.opening).toBe(DOUBLE_SIX);
      else if (all.some(isDouble)) {
        sawDouble = true;
        expect(isDouble(s.opening!)).toBe(true);
        expect(all.filter(isDouble).every((d) => pipsOf(d) <= pipsOf(s.opening!))).toBe(true);
      }
    }
    expect(sawDouble).toBe(true);
    // with no double in any hand: the heaviest tile (6|5 beats 6|4; 6|3 beats 5|4 with the same sum)
    expect(openingOf([[T(1, 2), T(5, 6)], [T(4, 6), T(0, 3)]])).toEqual({ seat: 0, tile: T(5, 6), reason: "heaviest" });
    expect(openingOf([[T(4, 5), T(0, 1)], [T(3, 6), T(0, 2)]])).toEqual({ seat: 1, tile: T(3, 6), reason: "heaviest" });
    expect(openingOf([[T(4, 5), T(2, 2)], [T(3, 6), T(4, 4)]])).toEqual({ seat: 1, tile: T(4, 4), reason: "double" });
  });

  it("a primeira pedra é obrigatória; quem não é da vez não joga", () => {
    const s = must(startGame(lobby(["a", "b", "c", "d"]), mulberry32(4))).state;
    const starter = s.players[s.turn];
    const other = starter.hand.find((t) => t !== DOUBLE_SIX)!;
    expect(playTile(s, starter.id, other)).toEqual({ ok: false, error: "must_open" });
    const notTurn = s.players[(s.turn + 1) % 4];
    expect(playTile(s, notTurn.id, notTurn.hand[0])).toEqual({ ok: false, error: "not_your_turn" });
    const after = must(playTile(s, starter.id, DOUBLE_SIX)).state;
    expect(after.chain).toEqual([{ tile: DOUBLE_SIX, left: 6, right: 6, by: starter.id }]);
    expect(after.turn).toBe((s.turn + 1) % 4);
    expect(after.opening).toBeNull();
  });
});

describe("jogar nas pontas", () => {
  // line 6|6 6|3 → ends 6 and 3
  const base = () =>
    game({
      hands: { a: [T(3, 5), T(2, 2), T(6, 1)], b: [T(0, 0), T(1, 1)] },
      chain: [
        [6, 6],
        [6, 3],
      ],
      boneyard: [],
    });

  it("encaixa numa ponta só: vai pra ela sem perguntar; a ponta muda pro outro número", () => {
    const s = must(playTile(base(), "a", T(3, 5))).state;
    expect(endsOf(s.chain)).toEqual({ left: 6, right: 5 });
    const s2 = must(playTile(base(), "a", T(6, 1))).state;
    expect(endsOf(s2.chain)).toEqual({ left: 1, right: 3 });
    expect(s2.start).toBe(1); // the first tile moved one place right in the array
  });

  it("encaixa nas duas com números diferentes: precisa escolher", () => {
    const s = game({
      hands: { a: [T(6, 3), T(0, 1)], b: [T(0, 0)] },
      chain: [
        [6, 2],
        [2, 3],
      ],
      boneyard: [],
    });
    // ends 6 and 3; the tile 6|3 fits both
    const m = legalMoves(s, "a").find((x) => x.tile === T(6, 3))!;
    expect(m.sides).toEqual(["left", "right"]);
    expect(needsSideChoice(m.sides, endsOf(s.chain))).toBe(true);
    expect(playTile(s, "a", T(6, 3))).toEqual({ ok: false, error: "choose_side" });
    expect(endsOf(must(playTile(s, "a", T(6, 3), "left")).state.chain)).toEqual({ left: 3, right: 3 });
    expect(endsOf(must(playTile(s, "a", T(6, 3), "right")).state.chain)).toEqual({ left: 6, right: 6 });
  });

  it("pontas com o mesmo número: não pergunta (tanto faz o lado)", () => {
    const s = game({ hands: { a: [T(6, 2), T(0, 1)], b: [T(0, 0)] }, chain: [[6, 6]], boneyard: [] });
    expect(needsSideChoice(["left", "right"], endsOf(s.chain))).toBe(false);
    expect(endsOf(must(playTile(s, "a", T(6, 2))).state.chain)).toEqual({ left: 6, right: 2 });
  });

  it("pedra que não encaixa, que não é sua ou lado errado: recusado", () => {
    expect(playTile(base(), "a", T(2, 2))).toEqual({ ok: false, error: "illegal_tile" });
    expect(playTile(base(), "a", T(0, 0))).toEqual({ ok: false, error: "not_in_hand" });
    expect(playTile(base(), "a", T(3, 5), "left")).toEqual({ ok: false, error: "illegal_tile" });
    expect(playTile(base(), "a", T(3, 5), "up" as never)).toEqual({ ok: false, error: "bad_side" });
  });
});

describe("comprar e passar", () => {
  it("compra do dorme até sair uma que encaixa (um clique só) e marca que não tinha os números das pontas", () => {
    // ends 6 and 3; boneyard: the next one is the LAST → 0|0, 1|2, then 3|4 (fits)
    const s = game({ hands: { a: [T(0, 1)], b: [T(5, 5)] }, chain: [[6, 3]], boneyard: [T(2, 4), T(3, 4), T(1, 2), T(0, 0)] });
    expect(passTurn(s, "a")).toEqual({ ok: false, error: "must_draw" });
    const d = must(drawTiles(s, "a")).state;
    expect(d.events).toEqual([{ t: "draw", p: "a", n: 3 }]);
    expect(d.players[0].hand).toEqual([T(0, 1), T(0, 0), T(1, 2), T(3, 4)]);
    expect(d.boneyard).toEqual([T(2, 4)]);
    expect(d.turn).toBe(0); // still my turn: now I have to play
    expect(d.lacks.a).toEqual([3, 6]);
    expect(d.stats!.a.drawn).toBe(3);
    expect(drawTiles(d, "a")).toEqual({ ok: false, error: "can_play" });
  });

  it("dorme vazio e nada encaixa: passa (toca); quem tem jogada não pode passar", () => {
    const s = game({ hands: { a: [T(0, 1), T(0, 2)], b: [T(3, 5), T(1, 1)] }, chain: [[6, 3]], boneyard: [] });
    expect(drawTiles(s, "a")).toEqual({ ok: false, error: "boneyard_empty" });
    const p = must(passTurn(s, "a")).state;
    expect(p.turn).toBe(1);
    expect(p.events).toEqual([{ t: "pass", p: "a" }]);
    expect(p.stats!.a.passes).toBe(1);
    expect(passTurn(p, "b")).toEqual({ ok: false, error: "can_play" });
  });
});

describe("batida: os quatro jeitos de bater", () => {
  /** a (seat 0) holds only `last`; 2 players. */
  const finishing = (last: number, chain: [number, number][]) => game({ hands: { a: [last], b: [T(0, 0), T(1, 1)] }, chain, boneyard: [] });

  it("simples (1): a última pedra encaixa numa ponta só", () => {
    const s = must(playTile(finishing(T(3, 5), [[6, 3]]), "a", T(3, 5))).state;
    expect(s.phase).toBe("hand_over");
    expect(s.result).toEqual({ kind: "batida", playerId: "a", side: 0, finish: "simple", points: 1, tile: T(3, 5) });
    expect(s.scores).toEqual([1, 0]);
    expect(s.nextStarter).toBe(0);
  });

  it("carroça (2): a última é uma carroça", () => {
    const s = must(playTile(finishing(T(3, 3), [[6, 3]]), "a", T(3, 3))).state;
    expect(s.result).toMatchObject({ finish: "carroca", points: 2 });
    expect(s.scores).toEqual([2, 0]);
  });

  it("lá-e-lô (3): pontas a e b, a última é a-b (não carroça)", () => {
    const s = must(
      playTile(
        finishing(T(6, 3), [
          [6, 2],
          [2, 3],
        ]),
        "a",
        T(6, 3),
        "left"
      )
    ).state;
    expect(s.result).toMatchObject({ finish: "laelo", points: 3 });
  });

  it("cruzada (4): carroça que encaixa nas duas pontas (as duas mostram o número dela)", () => {
    const s = must(
      playTile(
        finishing(T(3, 3), [
          [3, 6],
          [6, 2],
          [2, 3],
        ]),
        "a",
        T(3, 3)
      )
    ).state;
    expect(s.result).toMatchObject({ finish: "cruzada", points: 4 });
    expect(s.scores).toEqual([4, 0]);
    expect(s.stats!.a).toMatchObject({ cruzada: 1, points: 4, played: 1 });
  });

  it("finishOf cobre os quatro casos", () => {
    expect(finishOf(T(2, 5), { left: 2, right: 4 })).toBe("simple");
    expect(finishOf(T(2, 2), { left: 2, right: 4 })).toBe("carroca");
    expect(finishOf(T(2, 4), { left: 2, right: 4 })).toBe("laelo");
    expect(finishOf(T(2, 4), { left: 4, right: 2 })).toBe("laelo");
    expect(finishOf(T(4, 4), { left: 4, right: 4 })).toBe("cruzada");
    expect(FINISH_POINTS).toEqual({ simple: 1, carroca: 2, laelo: 3, cruzada: 4 });
  });

  it("com 4 jogadores os pontos vão pra dupla de quem bateu", () => {
    const s = game({ hands: { a: [T(0, 0)], b: [T(1, 1)], c: [T(2, 2)], d: [T(4, 5)] }, chain: [[6, 4]], turn: 3, scores: [1, 2] });
    const r = must(playTile(s, "d", T(4, 5))).state;
    expect(r.scores).toEqual([1, 3]); // d is seat 3 → partnership 1 (with b)
    expect(r.result).toMatchObject({ side: 1, playerId: "d" });
  });
});

describe("trancou", () => {
  it("ninguém joga e o dorme está vazio: a menor soma na mão leva 1 ponto e começa a próxima", () => {
    // ends 2 and 6; after a plays 6|6 nobody holds a 2 or a 6 (the other ones are out of this test)
    const s = game({ hands: { a: [T(6, 6), T(0, 1)], b: [T(1, 1), T(4, 4)] }, chain: [[2, 6]], boneyard: [] });
    const r = must(playTile(s, "a", T(6, 6))).state;
    expect(isBlocked(r)).toBe(true);
    expect(r.phase).toBe("hand_over");
    expect(r.result).toEqual({ kind: "trancou", sums: [1, 10], side: 0, points: 1 });
    expect(r.scores).toEqual([1, 0]);
    expect(r.nextStarter).toBe(0);
    expect(r.events.map((e) => e.t)).toEqual(["play", "trancou"]);
  });

  it("empate na soma: ninguém pontua e quem jogou a última pedra começa a próxima", () => {
    const s = game({ hands: { a: [T(6, 6), T(0, 5)], b: [T(1, 4)] }, chain: [[2, 6]], boneyard: [] });
    const r = must(playTile(s, "a", T(6, 6))).state;
    expect(r.result).toEqual({ kind: "trancou", sums: [5, 5], side: null, points: 0 });
    expect(r.scores).toEqual([0, 0]);
    expect(r.nextStarter).toBe(0);
  });

  it("com 4 jogadores soma a mão da dupla", () => {
    const s = game({
      hands: { a: [T(6, 6), T(0, 1)], b: [T(5, 5)], c: [T(0, 3)], d: [T(1, 3)] },
      chain: [[2, 6]],
    });
    const r = must(playTile(s, "a", T(6, 6))).state;
    // a+c = 1 + 3 = 4; b+d = 10 + 4 = 14
    expect(r.result).toEqual({ kind: "trancou", sums: [4, 14], side: 0, points: 1 });
    expect(r.nextStarter).toBe(0); // a has the fewest pips in the winning partnership
  });

  it("comprar até acabar o dorme sem achar jogada também pode trancar", () => {
    const s = game({ hands: { a: [T(0, 1)], b: [T(2, 2)] }, chain: [[6, 6]], boneyard: [T(0, 0)] });
    const r = must(drawTiles(s, "a")).state;
    expect(r.phase).toBe("hand_over");
    expect(r.result).toMatchObject({ kind: "trancou", sums: [1, 4], side: 0 });
  });
});

describe("mãos seguintes e fim da partida", () => {
  it("quem ganhou a mão começa a próxima com qualquer pedra", () => {
    const s = must(playTile(game({ hands: { a: [T(3, 5)], b: [T(0, 0)] }, chain: [[6, 3]], boneyard: [] }), "a", T(3, 5))).state;
    const n = must(nextHand(s, mulberry32(3))).state;
    expect(n.phase).toBe("playing");
    expect(n.handNumber).toBe(3);
    expect(n.turn).toBe(0);
    expect(n.opening).toBeNull();
    expect(n.chain).toEqual([]);
    expect(legalMoves(n, "a")).toHaveLength(7);
    expect(n.events).toEqual([{ t: "deal", hand: 3, p: "a", reason: "winner" }]);
    expect(allTiles(n).sort((x, y) => x - y)).toEqual(TILES.map((t) => t.id));
  });

  it("chegou no alvo: fim de partida com a classificação", () => {
    const s = game({ hands: { a: [T(3, 3)], b: [T(0, 0), T(1, 2)] }, chain: [[6, 3]], boneyard: [], scores: [5, 4], target: 6 });
    const done = must(playTile(s, "a", T(3, 3))).state;
    expect(done.scores).toEqual([7, 4]);
    const over = must(nextHand(done)).state;
    expect(over.phase).toBe("game_over");
    expect(over.winnerSide).toBe(0);
    expect(over.standings!.map((x) => [x.playerId, x.sidePoints])).toEqual([
      ["a", 7],
      ["b", 4],
    ]);
    expect(nextHand(over)).toEqual({ ok: false, error: "not_hand_over" });
    const back = returnToLobby(over);
    expect(back.phase).toBe("lobby");
    expect(back.scores).toEqual([]);
    expect(back.players.every((p) => p.hand.length === 0)).toBe(true);
    expect(back.target).toBe(6);
  });
});

describe("o que cada um vê (toView)", () => {
  it("a própria mão, só a contagem das outras, o dorme como número; tudo revelado só no fim da mão", () => {
    const s: DominoState = must(startGame(lobby(["a", "b", "c"]), mulberry32(8))).state;
    for (const viewer of s.players) {
      const v = toView(s, viewer.id);
      expect(v.hand).toEqual(viewer.hand);
      expect(v.players.map((p) => p.tiles)).toEqual([7, 7, 7]);
      expect(v.players.every((p) => !("hand" in p))).toBe(true);
      expect(v.boneyard).toBe(7);
      expect(v.revealed).toBeNull();
      const others = s.players.filter((p) => p.id !== viewer.id).flatMap((p) => p.hand);
      expect(v.hand.some((t) => others.includes(t))).toBe(false);
    }
    const spectator = toView(s, "zz");
    expect(spectator.hand).toEqual([]);
    expect(spectator.legal).toEqual([]);
    const over = must(playTile(game({ hands: { a: [T(3, 5)], b: [T(0, 0), T(1, 4)] }, chain: [[6, 3]], boneyard: [] }), "a", T(3, 5))).state;
    expect(toView(over, "a").revealed).toEqual({ a: [], b: [T(0, 0), T(1, 4)] });
  });

  it("pode comprar / vai passar sozinho: só pra quem é da vez", () => {
    const s = game({ hands: { a: [T(0, 1)], b: [T(2, 2)] }, chain: [[6, 6]], boneyard: [T(0, 0)] });
    expect(toView(s, "a").canDraw).toBe(true);
    expect(toView(s, "b").canDraw).toBe(false);
    const stuck = { ...s, boneyard: [], players: s.players.map((p) => (p.id === "b" ? { ...p, hand: [T(6, 2)] } : p)) };
    expect(toView(stuck, "a").autoPass).toBe(true);
    expect(toView(stuck, "b").autoPass).toBe(false);
  });
});
