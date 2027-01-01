import { describe, expect, it } from "vitest";
import { ACTION_KINDS, type ActionKind } from "@/lib/conchavo/cards";
import { type ConchavoState, declare, reply, toView } from "@/lib/conchavo/engine";
import { card, ctx, good, table } from "@/lib/conchavo/testing";
import { CONCHAVO_RULES } from "./rules";
import { CHAR_ACTIONS, PLAIN_ACTIONS, answers, claimOf, deciding, evidence, honestyOf, rivalsInOrder, statusOf, storyOf } from "./table";

const start = (over: Partial<ConchavoState> = {}) =>
  table({ ana: { hand: [card("sanfoneiro"), card("delegada")], coins: 8 }, bia: { hand: [card("fofoqueira"), card("delegada", 1)] }, caio: { hand: [card("trambiqueiro")], lost: [card("sanfoneiro", 1)] } }, over);
const act = (s: ConchavoState, a: ActionKind, t: string | null = null) => good(declare(s, s.turn!, a, t, ctx()));

describe("a mesa do Conchavo, do jeito que cada um vê", () => {
  it("todas as ações têm um botão, uma vez só", () => {
    expect([...PLAIN_ACTIONS, ...CHAR_ACTIONS].sort()).toEqual([...ACTION_KINDS].sort());
  });

  it("só eu sei se é verdade ou blefe", () => {
    const v = toView(start(), "ana");
    expect([honestyOf(v, null), honestyOf(v, "delegada"), honestyOf(v, "boiadeiro")]).toEqual(["free", "honest", "bluff"]);
  });

  it("os rivais ficam na ordem de jogo depois de mim; quem assiste vê todos", () => {
    expect(rivalsInOrder(toView(start(), "bia"), "bia").map((p) => p.id)).toEqual(["caio", "ana"]);
    expect(rivalsInOrder(toView(start(), null), "x")).toHaveLength(3);
  });

  it("quem ainda decide e quem já deixou passar", () => {
    let s = act(start(), "chapeu");
    s = good(reply(s, "bia", s.stepNo, { answer: "pass" }, ctx()));
    const v = toView(s, "caio");
    expect(answers(v)).toEqual([{ id: "bia", thinking: false }, { id: "caio", thinking: true }]);
    expect(deciding(v)).toEqual(["caio"]);
    expect(claimOf(v)).toEqual({ by: "ana", char: "sanfoneiro" });
    expect(statusOf(v, "caio")).toEqual({ text: "Você acredita em ana?", tone: "me" });
    expect(statusOf(toView(s, "bia"), "bia").text).toBe("Esperando caio");
  });

  it("a pista conta o que eu já vi, e lembra o que eu espiei", () => {
    const lie = toView(act(start({ turn: "bia" }), "chapeu"), "ana");
    expect(evidence(lie)).toBe("🔎 Sanfoneiro: você já viu 2 de 3");
    const s = start({ turn: "bia", peeks: [{ by: "ana", of: "bia", card: card("delegada", 1) }] });
    expect(evidence(toView(act(s, "multa", "ana"), "ana"))).toContain("Você espiou");
    expect(evidence(toView(act(start(), "vaquinha"), "bia"))).toBeNull();
  });

  it("a história de cada momento", () => {
    const s = start();
    expect(storyOf(toView(s, "ana"), "ana")).toBe("Sua vez");
    expect(storyOf(toView(s, "bia"), "bia")).toBe("Vez de ana");
    const t = act(s, "trambique", "bia");
    expect(storyOf(toView(t, "bia"), "bia")).toBe("ana diz que tem o Trambiqueiro e quer passar a perna em você");
    const b = good(reply(t, "bia", t.stepNo, { answer: "block", char: "delegada" }, ctx()));
    expect(storyOf(toView(b, "ana"), "ana")).toBe("bia diz que tem a Delegada e barra");
    expect(statusOf(toView(b, "ana"), "ana").text).toBe("Você acredita em bia?");
    const l = act(s, "escandalo", "bia");
    expect(storyOf(toView(l, "bia"), "bia")).toContain("escândalo");
    expect(statusOf(toView(l, "bia"), "bia").text).toBe("Qual aliado vai embora?");
  });

  it("textos sem travessão", () => {
    expect(JSON.stringify(CONCHAVO_RULES)).not.toMatch(/[—–]/);
  });
});
