import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { DominoView, drawTiles, nextHand, passTurn, playTile, startGame, toView } from "./engine";
import { describeDominoEvents, diffDomino } from "./feed";
import { T, game, lobby, must } from "./testKit";

const texts = (items: { text: string }[]) => items.map((i) => i.text);

/** No em dash, en dash or spaced hyphen in what the player reads. */
const noDashes = (s: string) => !/[—–]| - /.test(s);

describe("linhas do histórico", () => {
  const two = toView(game({ hands: { a: [T(3, 5)], b: [T(0, 0)] }, chain: [[6, 3]] }), "a");
  const players = { players: two.players.map((p, i) => ({ ...p, name: i === 0 ? "Ana" : "Zeca" })) };

  it("jogou, comprou N, passou ✋", () => {
    const items = describeDominoEvents(
      players,
      [
        { t: "play", p: "b", tile: T(3, 5), side: "right" },
        { t: "play", p: "a", tile: T(6, 6), side: "left" },
        { t: "draw", p: "b", n: 3 },
        { t: "draw", p: "a", n: 1 },
        { t: "pass", p: "b" },
      ],
      { me: "a" }
    );
    expect(texts(items)).toEqual(["🔸 Zeca jogou 3|5", "🔸 Você jogou carroça de sena", "📥 Zeca comprou 3 pedras", "📥 Você comprou 1 pedra", "Zeca passou ✋"]);
    expect(items[1].tone).toBe("good");
  });

  it("batida com o tipo e os pontos (e pra qual dupla, com 4)", () => {
    const one = describeDominoEvents(players, [{ t: "batida", p: "b", finish: "laelo", points: 3 }], { me: "a" });
    expect(texts(one)).toEqual(["🏁 Zeca bateu de lá-e-lô: +3 pontos"]);
    expect(one[0].tone).toBe("bad");
    const four = toView(game({ hands: { a: [T(0, 0)], b: [T(1, 1)], c: [T(2, 2)], d: [T(3, 3)] } }), "a");
    const named = { players: four.players.map((p, i) => ({ ...p, name: ["Ana", "Beto", "Cris", "Duda"][i] })) };
    const line = describeDominoEvents(named, [{ t: "batida", p: "c", finish: "carroca", points: 2 }], { me: "a" });
    expect(texts(line)).toEqual(["🏁 Cris bateu de carroça: +2 pontos pra Você e Cris"]);
    expect(line[0].tone).toBe("good");
    expect(texts(describeDominoEvents(named, [{ t: "batida", p: "b", finish: "simple", points: 1 }], { me: null }))).toEqual(["🏁 Beto bateu: +1 ponto pra Beto e Duda"]);
    expect(texts(describeDominoEvents(named, [{ t: "batida", p: "d", finish: "cruzada", points: 4 }], { me: null }))).toEqual(["🏁 Duda bateu de cruzada: +4 pontos pra Beto e Duda"]);
  });

  it("trancou com as contagens de cada lado; empate", () => {
    expect(texts(describeDominoEvents(players, [{ t: "trancou", sums: [5, 12], side: 0, points: 1 }], { me: "a" }))).toEqual(["🔒 Trancou! Pontos na mão: Você 5, Zeca 12. +1 ponto pra Você."]);
    expect(texts(describeDominoEvents(players, [{ t: "trancou", sums: [7, 7], side: null, points: 0 }], { me: null }))).toEqual(["🔒 Trancou! Pontos na mão: Ana 7, Zeca 7. Empate, ninguém pontua."]);
  });

  it("quem começa cada mão e por quê", () => {
    const lines = describeDominoEvents(
      players,
      [
        { t: "deal", hand: 1, p: "b", reason: "six" },
        { t: "deal", hand: 1, p: "a", reason: "double" },
        { t: "deal", hand: 1, p: "b", reason: "heaviest" },
        { t: "deal", hand: 2, p: "b", reason: "winner" },
        { t: "deal", hand: 3, p: "a", reason: "tie" },
      ],
      { me: "a" }
    );
    expect(texts(lines)).toEqual([
      "▶️ Partida começou. Zeca começa com a carroça de sena",
      "▶️ Partida começou. Você começa com a maior carroça",
      "▶️ Partida começou. Zeca começa com a pedra mais pesada",
      "▶️ Mão 2: Zeca começa (ganhou a mão anterior)",
      "▶️ Mão 3: Você começa (jogou a última pedra)",
    ]);
  });

  it("nenhuma linha tem travessão", () => {
    const all = describeDominoEvents(
      players,
      [
        { t: "deal", hand: 1, p: "b", reason: "six" },
        { t: "play", p: "b", tile: T(3, 5), side: "right" },
        { t: "draw", p: "b", n: 3 },
        { t: "pass", p: "b" },
        { t: "batida", p: "b", finish: "laelo", points: 3 },
        { t: "trancou", sums: [5, 12], side: 0, points: 1 },
      ],
      { me: "a" }
    );
    for (const t of texts(all)) expect(noDashes(t)).toBe(true);
  });
});

describe("diffDomino", () => {
  it("lobby zera; partida nova anuncia quem começa; cada ação nova vira linha; fim da partida anuncia o vencedor", () => {
    const rng = mulberry32(3);
    const s0 = must(startGame(lobby(["a", "b"]), rng)).state;
    const v0 = toView(s0, "a");
    expect(diffDomino(null, toView(lobby(["a", "b"]), "a"), { me: "a" })).toEqual({ reset: true, items: [] });
    const first = diffDomino(null, v0, { me: "a" });
    expect(first.reset).toBe(true);
    expect(first.items[0].text).toMatch(/^▶️ Partida começou/);

    const me = s0.players[s0.turn];
    const s1 = must(playTile(s0, me.id, s0.opening!)).state;
    const d1 = diffDomino(v0, toView(s1, "a"), { me: "a" });
    expect(d1.reset).toBe(false);
    expect(d1.items).toHaveLength(1);
    expect(d1.items[0].text).toMatch(/jogou/);
    // nothing new: no line
    expect(diffDomino(toView(s1, "a"), toView(s1, "a"), { me: "a" }).items).toEqual([]);

    // reload in the middle of the match: no made up history
    expect(diffDomino(null, toView(s1, "a"), { me: "a" })).toEqual({ reset: true, items: [] });
  });

  it("quem cai e quem volta; vencedor da partida", () => {
    const s = game({ hands: { a: [T(3, 3)], b: [T(0, 0), T(1, 2)] }, chain: [[6, 3]], boneyard: [], scores: [5, 0] });
    const v: DominoView = toView(s, "a");
    const dropped = toView({ ...s, players: s.players.map((p) => (p.id === "b" ? { ...p, connected: false } : p)) }, "a");
    expect(texts(diffDomino(v, dropped, { me: "a" }).items)).toEqual(["📡 B desconectou, um bot assume"]);
    expect(texts(diffDomino(dropped, v, { me: "a" }).items)).toEqual(["📡 B voltou pra partida"]);
    const done = must(playTile(s, "a", T(3, 3))).state;
    const over = must(nextHand(done)).state;
    const d = diffDomino(toView(done, "a"), toView(over, "a"), { me: "a" });
    expect(texts(d.items)).toEqual(["🏆 Você venceu a partida!"]);
    expect(d.items[0].tone).toBe("good");
  });

  it("partida de 4: a dupla vence no plural", () => {
    const s = game({ hands: { a: [T(3, 3)], b: [T(0, 0)], c: [T(1, 1)], d: [T(2, 2)] }, chain: [[6, 3]], scores: [5, 0] });
    const done = must(playTile(s, "a", T(3, 3))).state;
    const over = must(nextHand(done)).state;
    expect(texts(diffDomino(toView(done, "b"), toView(over, "b"), { me: "b" }).items)).toEqual(["🏆 A e C venceram a partida!"]);
  });

  it("uma ação de cada tipo gera exatamente as linhas dela", () => {
    const s = game({ hands: { a: [T(0, 1)], b: [T(2, 2), T(6, 5)] }, chain: [[6, 6]], boneyard: [T(0, 0)] });
    const drew = must(drawTiles(s, "a")).state; // draws 0|0, the boneyard runs out and the hand locks? b has 6|5: no
    expect(texts(diffDomino(toView(s, "a"), toView(drew, "a"), { me: "a" }).items)).toEqual(["📥 Você comprou 1 pedra"]);
    const passed = must(passTurn(drew, "a")).state;
    expect(texts(diffDomino(toView(drew, "a"), toView(passed, "a"), { me: "a" }).items)).toEqual(["Você passou ✋"]);
  });
});
