import { describe, expect, it } from "vitest";
import type { Card } from "./rules";
import { createInitialState, type GameState } from "./state-machine";
import { HIDDEN_CARD, fodinhaView, isHiddenCard } from "./view";

const c = (suit: Card["suit"], value: Card["value"]): Card => ({ suit, value });
const game = (round: number, hands: Record<string, Card[]>): GameState => {
  const base = createInitialState(Object.keys(hands).map((id) => ({ id, name: id })));
  return { ...base, phase: "playing", currentRoundCards: round, players: base.players.map((p) => ({ ...p, cards: hands[p.id] })) };
};
const cardsOf = (s: GameState, id: string) => s.players.find((p) => p.id === id)!.cards;

describe("o que cada pessoa vê da Fodinha", () => {
  const two = game(2, { ana: [c("hearts", "A"), c("clubs", "4")], beto: [c("spades", "K"), c("diamonds", "7")] });

  it("rodada normal: vejo as minhas cartas; as dos outros só pela quantidade", () => {
    const v = fodinhaView(two, "ana");
    expect(cardsOf(v, "ana")).toEqual(cardsOf(two, "ana"));
    expect(cardsOf(v, "beto")).toEqual([HIDDEN_CARD, HIDDEN_CARD]);
    expect(JSON.stringify(v)).not.toContain('"K"');
  });

  it("rodada de 1 carta (às cegas): vejo a carta dos outros e NÃO a minha", () => {
    const blind = game(1, { ana: [c("hearts", "A")], beto: [c("spades", "K")] });
    const v = fodinhaView(blind, "ana");
    expect(cardsOf(v, "ana")).toEqual([HIDDEN_CARD]);
    expect(cardsOf(v, "beto")).toEqual([c("spades", "K")]);
    expect(JSON.stringify(v)).not.toContain('"A"');
  });

  it("quem só assiste: nada nas rodadas normais, todas as cartas na rodada às cegas", () => {
    expect(fodinhaView(two, null).players.every((p) => p.cards.every(isHiddenCard))).toBe(true);
    expect(fodinhaView(two, "zed").players.every((p) => p.cards.every(isHiddenCard))).toBe(true);
    const blind = game(1, { ana: [c("hearts", "A")], beto: [c("spades", "K")] });
    expect(fodinhaView(blind, null).players.every((p) => p.cards.every((card) => !isHiddenCard(card)))).toBe(true);
  });

  it("as cartas da mesa continuam públicas e o estado original não muda", () => {
    const withTable = { ...two, tableCards: [{ playerId: "beto", card: c("spades", "3") }] };
    const before = JSON.stringify(withTable);
    expect(fodinhaView(withTable, "ana").tableCards).toEqual(withTable.tableCards);
    expect(JSON.stringify(withTable)).toBe(before);
  });
});
