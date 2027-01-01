import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { CHARS, SCANDAL_COST } from "./cards";
import { chooseAction, chooseReply, copiesInSight, worstCard } from "./bot";
import { BOT_LEVELS, ConchavoState, declare, reply } from "./engine";
import { card, ctx, good, table } from "./testing";

const base = () =>
  table({
    bot: { hand: [card("sanfoneiro"), card("sanfoneiro", 1)], coins: 3 },
    bia: { hand: [card("fofoqueira"), card("delegada")], coins: 4 },
    caio: { hand: [card("trambiqueiro")], lost: [card("benzedeira")], coins: 6 },
  });
/** The same table with everything the bot can't see shuffled: the others' hands and the deck. */
function hidden(s: ConchavoState, me: string, seed: number): ConchavoState {
  const rng = mulberry32(seed);
  const pool = [...s.deck, ...s.players.filter((p) => p.id !== me).flatMap((p) => p.hand)].map((c) => ({ c, k: rng() })).sort((a, b) => a.k - b.k).map((x) => x.c);
  const players = s.players.map((p) => (p.id === me ? p : { ...p, hand: pool.splice(0, p.hand.length) }));
  return { ...s, players, deck: pool };
}

describe("bots do Conchavo", () => {
  it("decidem igual quando só muda o que eles não podem ver", () => {
    for (const level of BOT_LEVELS) {
      for (let seed = 1; seed <= 60; seed++) {
        const s = base();
        const other = hidden(s, "bot", seed);
        expect(chooseAction(other, "bot", level, mulberry32(seed))).toEqual(chooseAction(s, "bot", level, mulberry32(seed)));
        const asked = good(declare({ ...s, turn: "bia" }, "bia", "trambique", "bot", ctx()));
        expect(chooseReply(hidden(asked, "bot", seed), "bot", level, mulberry32(seed))).toEqual(chooseReply(asked, "bot", level, mulberry32(seed)));
      }
    }
  });

  it("toda escolha é uma jogada que as regras aceitam", () => {
    for (const level of BOT_LEVELS) {
      for (let seed = 1; seed <= 200; seed++) {
        const s = base();
        s.players[0].coins = seed % 13;
        const { action, target } = chooseAction(s, "bot", level, mulberry32(seed));
        expect(declare(s, "bot", action, target, ctx()).ok).toBe(true);
      }
    }
  });

  it("com moedas pro escândalo, o difícil não perde a chance", () => {
    const s = base();
    s.players[0].coins = SCANDAL_COST;
    for (let seed = 1; seed <= 30; seed++) expect(chooseAction(s, "bot", "hard", mulberry32(seed)).action).toBe("escandalo");
  });

  it("duvida sempre quando as 3 cartas do personagem estão à vista dele", () => {
    const s = table({ bot: { hand: [card("sanfoneiro"), card("sanfoneiro", 1)] }, bia: { hand: [card("fofoqueira"), card("delegada")] }, caio: { hand: [card("trambiqueiro")], lost: [card("sanfoneiro", 2)] } });
    const lie = good(declare({ ...s, turn: "bia" }, "bia", "chapeu", null, ctx()));
    expect(copiesInSight(lie, lie.players[0], "sanfoneiro", "bia")).toBe(3);
    for (let seed = 1; seed <= 30; seed++) expect(chooseReply(lie, "bot", "hard", mulberry32(seed))).toEqual({ answer: "doubt" });
  });

  it("confia no que viu com a Fofoqueira", () => {
    const s = base();
    const asked = good(declare({ ...s, turn: "bia", peeks: [{ by: "bot", of: "bia", card: card("delegada") }] }, "bia", "multa", "caio", ctx()));
    for (let seed = 1; seed <= 30; seed++) expect(chooseReply(asked, "bot", "medium", mulberry32(seed))).toEqual({ answer: "pass" });
    const lie = good(declare({ ...s, turn: "caio", peeks: [{ by: "bot", of: "caio", card: card("trambiqueiro") }] }, "caio", "chapeu", null, ctx()));
    for (let seed = 1; seed <= 30; seed++) expect(chooseReply(lie, "bot", "medium", mulberry32(seed))).toEqual({ answer: "doubt" });
  });

  it("se defende com a verdade, e a resposta sempre vale", () => {
    const s = table({ bot: { hand: [card("delegada", 1), card("boiadeiro")] }, bia: { hand: [card("trambiqueiro"), card("delegada")] } });
    const asked = good(declare({ ...s, turn: "bia" }, "bia", "trambique", "bot", ctx()));
    for (let seed = 1; seed <= 30; seed++) expect(chooseReply(asked, "bot", "hard", mulberry32(seed))).toEqual({ answer: "block", char: "delegada" });
    for (const level of BOT_LEVELS) for (let seed = 1; seed <= 100; seed++) expect(reply(asked, "bot", asked.stepNo, chooseReply(asked, "bot", level, mulberry32(seed)), ctx()).ok).toBe(true);
  });

  it("solta primeiro a carta repetida, depois a mais fraca", () => {
    expect(worstCard([card("sanfoneiro"), card("sanfoneiro", 1), card("fofoqueira")], "hard", () => 0)).toBe(card("sanfoneiro", 1));
    expect(worstCard([card("boiadeiro"), card("fofoqueira")], "medium", () => 0)).toBe(card("fofoqueira"));
    expect(CHARS).toHaveLength(6);
  });
});
