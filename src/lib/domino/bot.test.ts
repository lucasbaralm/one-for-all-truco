import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { BotAction, chooseBotAction, endsAfter } from "./bot";
import { BotLevel, DominoState, currentPlayer, drawTiles, legalMoves, nextHand, passTurn, playTile, startGame } from "./engine";
import { T, game, lobby, must } from "./testKit";

const LEVELS: BotLevel[] = ["easy", "medium", "hard"];

const isLegal = (s: DominoState, a: BotAction) => {
  const me = currentPlayer(s)!;
  const moves = legalMoves(s, me.id);
  if (a.type === "play") return moves.some((m) => m.tile === a.tile && m.sides.includes(a.side));
  if (a.type === "draw") return moves.length === 0 && s.boneyard.length > 0;
  return moves.length === 0 && s.boneyard.length === 0;
};

describe("chooseBotAction: o básico", () => {
  it("sem jogada compra (se tem dorme) ou passa; fora da vez não faz nada", () => {
    const s = game({ hands: { a: [T(0, 1)], b: [T(2, 2)] }, chain: [[6, 6]], boneyard: [T(0, 0)] });
    for (const level of LEVELS) expect(chooseBotAction(s, "a", level, mulberry32(1))).toEqual({ type: "draw" });
    const empty = { ...s, boneyard: [] };
    for (const level of LEVELS) expect(chooseBotAction(empty, "a", level, mulberry32(1))).toEqual({ type: "pass" });
    expect(chooseBotAction(s, "b", "hard", mulberry32(1))).toEqual({ type: "pass" });
  });

  it("abre a partida com a pedra obrigatória", () => {
    const s = must(startGame(lobby(["a", "b", "c", "d"]), mulberry32(3))).state;
    const me = currentPlayer(s)!;
    for (const level of LEVELS) expect(chooseBotAction(s, me.id, level, mulberry32(2))).toMatchObject({ type: "play", tile: s.opening });
  });

  it("nunca escolhe jogada ilegal, em centenas de situações de partidas reais e nos três níveis", () => {
    const rng = mulberry32(17);
    let checked = 0;
    for (const n of [2, 3, 4]) {
      let s = must(startGame(lobby(["a", "b", "c", "d"].slice(0, n)), rng)).state;
      for (let step = 0; step < 500 && s.phase !== "game_over"; step++) {
        if (s.phase === "hand_over") {
          s = must(nextHand(s, rng)).state;
          continue;
        }
        const me = currentPlayer(s)!;
        for (const level of LEVELS) {
          const a = chooseBotAction(s, me.id, level, rng);
          if (!isLegal(s, a)) throw new Error(`${level} escolheu ${JSON.stringify(a)}`);
          checked++;
        }
        const a = chooseBotAction(s, me.id, LEVELS[step % 3], rng);
        s = must(a.type === "play" ? playTile(s, me.id, a.tile, a.side) : a.type === "draw" ? drawTiles(s, me.id) : passTurn(s, me.id)).state;
      }
    }
    expect(checked).toBeGreaterThan(500);
  });

  it("endsAfter: a ponta onde a pedra entra vira o outro número dela", () => {
    expect(endsAfter({ left: 2, right: 3 }, T(3, 5), "right")).toEqual({ left: 2, right: 5 });
    expect(endsAfter({ left: 2, right: 3 }, T(2, 6), "left")).toEqual({ left: 6, right: 3 });
    expect(endsAfter(null, T(4, 1), "right")).toEqual({ left: 1, right: 4 });
  });
});

describe("prioridades de cada nível", () => {
  it("fácil: qualquer pedra que encaixa, ao acaso", () => {
    const s = game({ hands: { a: [T(6, 5), T(6, 4), T(1, 0), T(6, 2)], b: [T(3, 3)] }, chain: [[6, 1]], boneyard: [] });
    const picks = new Set<number>();
    for (let seed = 1; seed < 60; seed++) {
      const a = chooseBotAction(s, "a", "easy", mulberry32(seed));
      if (a.type === "play") picks.add(a.tile);
    }
    expect(picks.size).toBeGreaterThan(2);
  });

  it("médio: se livra primeiro das pedras pesadas e das carroças", () => {
    const s = game({ hands: { a: [T(6, 6), T(1, 0), T(6, 2)], b: [T(3, 3)] }, chain: [[6, 1]], boneyard: [] });
    expect(chooseBotAction(s, "a", "medium", mulberry32(1))).toEqual({ type: "play", tile: T(6, 6), side: "left" });
    const noDouble = game({ hands: { a: [T(6, 5), T(1, 0), T(6, 2)], b: [T(3, 3)] }, chain: [[6, 1]], boneyard: [] });
    expect(chooseBotAction(noDouble, "a", "medium", mulberry32(1))).toMatchObject({ tile: T(6, 5) });
  });

  it("difícil: bate sempre que pode", () => {
    const s = game({ hands: { a: [T(3, 5)], b: [T(0, 0), T(1, 1)] }, chain: [[6, 3]], boneyard: [] });
    expect(chooseBotAction(s, "a", "hard", mulberry32(1))).toEqual({ type: "play", tile: T(3, 5), side: "right" });
  });

  it("difícil: com 2 pedras, prepara a batida de carroça (guarda a carroça pro fim)", () => {
    // ends 2 and 3: playing 2|5 leaves 5 and 3, and the 3|3 goes out as a carroça next time
    const s = game({ hands: { a: [T(3, 3), T(2, 5)], b: [T(0, 0), T(1, 1), T(4, 4)] }, chain: [[2, 3]], boneyard: [] });
    expect(chooseBotAction(s, "a", "hard", mulberry32(1))).toEqual({ type: "play", tile: T(2, 5), side: "left" });
    expect(chooseBotAction(s, "a", "medium", mulberry32(1))).toMatchObject({ tile: T(3, 3) }); // medium just dumps the double
  });

  it("difícil: prefere a cruzada (4) ao lá-e-lô (3)", () => {
    // ends 3 and 1; 1|3 on the 1 end leaves 3 and 3 → the 3|3 goes out across (cruzada)
    const s = game({
      hands: { a: [T(3, 3), T(1, 3)], b: [T(0, 0), T(4, 4), T(5, 5)] },
      chain: [
        [3, 2],
        [2, 1],
      ],
      boneyard: [],
    });
    expect(chooseBotAction(s, "a", "hard", mulberry32(1))).toEqual({ type: "play", tile: T(1, 3), side: "right" });
  });

  it("difícil: deixa na ponta o número que o próximo adversário não tem (ele passou nesse número)", () => {
    const s = game({
      hands: { a: [T(1, 4), T(1, 5), T(0, 0), T(3, 3)], b: [T(6, 6), T(2, 6), T(0, 6)] },
      chain: [[2, 1]],
      boneyard: [],
      lacks: { b: [4] },
    });
    expect(chooseBotAction(s, "a", "hard", mulberry32(1))).toMatchObject({ tile: T(1, 4) });
    expect(chooseBotAction(s, "a", "medium", mulberry32(1))).toMatchObject({ tile: T(1, 5) }); // medium only sees the pips
  });

  it("difícil: com 4 jogadores, não deixa ponta que o parceiro não tem e joga nos números dele", () => {
    const base = {
      hands: { a: [T(1, 4), T(1, 5), T(0, 0)], b: [T(6, 6)], c: [T(2, 2)], d: [T(3, 3)] },
      chain: [[2, 1]] as [number, number][],
    };
    // the partner (c) passed on 5
    expect(chooseBotAction(game({ ...base, lacks: { c: [5] } }), "a", "hard", mulberry32(1))).toMatchObject({ tile: T(1, 4) });
    // the partner has been playing 4s (signal): the lighter 1|4 beats the heavier 1|6; the same line played by an opponent does not
    const chain: [number, number][] = [
      [2, 4],
      [4, 3],
      [3, 1],
    ];
    const hands = { a: [T(1, 4), T(1, 6), T(0, 0)], b: [T(6, 6)], c: [T(2, 2)], d: [T(3, 3)] };
    const by = (who: string) => {
      const g = game({ hands, chain });
      return { ...g, chain: g.chain.map((p) => ({ ...p, by: who })) };
    };
    expect(chooseBotAction(by("c"), "a", "hard", mulberry32(1))).toMatchObject({ tile: T(1, 4) });
    expect(chooseBotAction(by("d"), "a", "hard", mulberry32(1))).toMatchObject({ tile: T(1, 6) });
  });
});
