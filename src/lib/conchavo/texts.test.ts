import { describe, expect, it } from "vitest";
import { ACTION_KINDS, CHARS } from "./cards";
import { ConchavoEvent, declare, reply, toView } from "./engine";
import { describeConchavoEvents, diffConchavo } from "./feed";
import { ACTION_INFO, CHAR_INFO } from "./labels";
import { CONCHAVO_ERROR_LABEL } from "./protocol";
import { botsSetupMessages, parseBotsSetup } from "./setup";
import { myChips, resultLabel, standingLine } from "./summary";
import { card, ctx, good, table } from "./testing";

const start = () => table({ ana: { hand: [card("sanfoneiro"), card("boiadeiro")] }, bia: { hand: [card("fofoqueira"), card("delegada")] }, caio: { hand: [card("trambiqueiro"), card("benzedeira")] } });
const players = toView(start(), null).players;
const say = (e: ConchavoEvent, me: string | null = null) => describeConchavoEvents({ players }, [e], { me }).map((x) => x.text);

describe("histórico", () => {
  it("cada coisa que acontece vira uma linha, do ponto de vista de quem lê", () => {
    expect(say({ t: "declare", p: "ana", action: "trambique", target: "bia" }, "bia")).toEqual(["🃏 ana diz que tem o Trambiqueiro e quer passar a perna em você"]);
    expect(say({ t: "block", p: "bia", char: "delegada", action: "trambique", actor: "ana" }, "bia")).toEqual(["✋ Você diz que tem a Delegada e barra"]);
    expect(say({ t: "doubt", by: "caio", of: "bia", char: "delegada", proven: true })[0]).toContain("bia tinha mesmo a Delegada");
    expect(say({ t: "doubt", by: "caio", of: "bia", char: "delegada", proven: false })[0]).toContain("bia não tinha a Delegada");
    expect(say({ t: "lost", p: "bia", char: "delegada", why: "bluff", out: true })).toHaveLength(2);
    expect(say({ t: "coins", p: "ana", action: "chapeu", gain: 3, from: [{ p: "bia", n: 1 }, { p: "caio", n: 1 }] })).toEqual(["🎩 ana ganhou 3 moedas (de bia e caio)"]);
    expect(say({ t: "coins", p: "ana", action: "multa", gain: 1, from: [{ p: "bia", n: 3 }] })).toEqual(["🚨 bia perdeu 3 moedas na multa"]);
    expect(say({ t: "declare", p: "ana", action: "bico", target: null })).toEqual([]);
  });

  it("a espiada só diz o personagem pra quem viu e pra quem foi visto", () => {
    expect(say({ t: "peek", p: "ana", target: "bia", char: "delegada" }, "ana")[0]).toContain("Delegada");
    expect(say({ t: "peek", p: "ana", target: "bia", char: "delegada" }, "bia")[0]).toContain("na sua mão");
    expect(say({ t: "peek", p: "ana", target: "bia", char: null }, "caio")).toEqual(["👀 ana espiou um aliado de bia"]);
  });

  it("diff: anuncia o que mudou, uma vez só, e recomeça em partida nova", () => {
    const a = toView(start(), "caio");
    const s = good(declare(start(), "ana", "chapeu", null, ctx()));
    const b = toView({ ...s, gameNumber: a.gameNumber }, "caio");
    expect(diffConchavo(null, b, { me: "caio" })).toEqual({ reset: true, items: [] });
    expect(diffConchavo(a, b, { me: "caio" }).items).toHaveLength(1);
    expect(diffConchavo(b, b, { me: "caio" })).toEqual({ reset: false, items: [] });
    const passed = toView(good(reply(s, "bia", s.stepNo, { answer: "pass" }, ctx())), "caio");
    expect(diffConchavo(b, { ...passed, gameNumber: b.gameNumber }, { me: "caio" }).items).toEqual([]);
    expect(diffConchavo(b, { ...b, gameNumber: 9 }, { me: "caio" }).reset).toBe(true);
    const gone = { ...b, players: b.players.map((p) => (p.id === "bia" ? { ...p, connected: false } : p)) };
    expect(diffConchavo(b, gone, { me: "caio" }).items[0].text).toContain("desconectou");
    expect(diffConchavo(b, { ...b, phase: "game_over", winnerId: "caio" }, { me: "caio" }).items[0].text).toBe("🏆 Você venceu!");
  });
});

describe("textos", () => {
  const s = { playerId: "ana", name: "Ana", place: 1, allies: 1, bluffs: 2, caught: 1, rightDoubts: 1, wrongDoubts: 0, hits: 2 };
  it("resumo da partida", () => {
    expect(resultLabel(s)).toBe("sobrou com 1 aliado");
    expect(resultLabel({ ...s, place: 3, allies: 0 })).toBe("3º lugar");
    expect(standingLine(s)).toBe("2 blefes (1 pego) · 1 dúvida certa · derrubou 2 aliados");
    expect(standingLine({ ...s, bluffs: 0, caught: 0, rightDoubts: 0, wrongDoubts: 2, hits: 0 })).toBe("não blefou · 2 dúvidas erradas");
    expect(myChips(s)).toEqual(["🎭 2 blefes", "😏 1 passou batido", "🎯 1 mentira pega", "💥 2 aliados derrubados"]);
    expect(myChips(undefined)).toEqual([]);
  });

  it("todo personagem e toda ação têm texto, e nada usa travessão", () => {
    for (const c of CHARS) expect(CHAR_INFO[c].power.length).toBeGreaterThan(5);
    for (const a of ACTION_KINDS) expect(ACTION_INFO[a].hint.length).toBeGreaterThan(3);
    expect(JSON.stringify([CHAR_INFO, ACTION_INFO, CONCHAVO_ERROR_LABEL])).not.toMatch(/[—–]/);
  });

  it("contra bots pela URL", () => {
    expect(parseBotsSetup({})).toBeUndefined();
    expect(parseBotsSetup({ bots: "9", level: "hard" })).toEqual({ bots: 5, level: "hard" });
    expect(parseBotsSetup({ bots: "x", level: "x" })).toEqual({ bots: 3, level: "medium" });
    expect(botsSetupMessages({ bots: 2, level: "easy" }).map((m) => m.type)).toEqual(["add_bot", "add_bot", "start"]);
  });
});
