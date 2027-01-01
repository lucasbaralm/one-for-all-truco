import { describe, expect, it } from "vitest";
import { diffWith } from "@/lib/roomkit/feed";
import { MAX_PLAYERS, type VinteumState, hit, nextRound, stand, startGame, toView } from "./engine";
import { VINTEUM_ERROR_LABEL, chipsLabel, listNames, myChips, resultLabel, standingLine, totalLabel, vinteumLines } from "./feed";
import { DEFAULT_ROUNDS, MAX_BOTS, botsSetupMessages, parseBotsSetup } from "./setup";
import { cards, dealt, lobbyOf } from "./testkit";

const ok = (r: { ok: boolean; state?: VinteumState }) => r.state!;

describe("o histórico", () => {
  const round = () => {
    let s = dealt({ ana: { cards: "10 6", bet: 100, chips: 0 }, bia: { cards: "A K", done: true, bet: 10 }, caio: { cards: "10 8" } }, "10 8", "K");
    s = ok(hit(s, "ana", 0));
    return ok(stand(s, "caio", 0));
  };
  it("conta a banca, cada resultado e quem ficou sem fichas, com Você no lugar certo", () => {
    const lines = vinteumLines(toView(round(), "ana"), "ana");
    expect(lines.map((l) => l.text)).toEqual(["🏠 A banca parou em 18", "Você estourou: -100", "🫙 Você ficou sem fichas", "bia fez 21 de cara: +15", "caio empatou"]);
    expect(lines.map((l) => l.tone)).toEqual(["special", "bad", "bad", "good", "info"]);
    expect(vinteumLines(toView(round(), null), null)[1].text).toBe("ana estourou: -100");
  });
  it("partida nova limpa a lista e anuncia a rodada; recarregar no meio não inventa nada", () => {
    const lobby = toView(lobbyOf("ana", "bia"), "ana");
    const start = toView(ok(startGame(lobbyOf("ana", "bia"), 0)), "ana");
    expect(diffWith(vinteumLines, lobby, start, "ana")).toEqual({ reset: true, items: [{ text: "▶️ Rodada 1 de 8: façam as apostas", tone: "info" }] });
    expect(diffWith(vinteumLines, null, toView(round(), "ana"), "ana").items).toEqual([]);
    const s = round();
    expect(diffWith(vinteumLines, toView(s, "ana"), toView(ok(nextRound(s, 0)), "ana"), "ana").items.map((i) => i.text)).toEqual(["▶️ Rodada 2 de 8: façam as apostas"]);
  });
  it("a banca que estoura e a que faz 21 de cara têm frase própria", () => {
    const end = (house: string, deck: string) => vinteumLines(toView(ok(stand(dealt({ ana: { cards: "10 8" } }, house, deck), "ana", 0)), null), null)[0].text;
    expect(end("10 6", "K")).toBe("🏠 A banca estourou com 26");
    expect(end("A K", "")).toBe("🏠 A banca fez 21 de cara");
  });
});

describe("os textos do fim", () => {
  const s = { playerId: "ana", name: "ana", chips: 130, won: 3, naturals: 1, peak: 160, outAt: 0 };
  it("singular, plural e quem quebrou", () => {
    expect([chipsLabel(1), chipsLabel(0), chipsLabel(130)]).toEqual(["1 ficha", "0 fichas", "130 fichas"]);
    expect([resultLabel(s), resultLabel({ ...s, chips: 0, outAt: 4 })]).toEqual(["130 fichas", "saiu na 4ª rodada"]);
    expect(standingLine(s)).toBe("ganhou 3 rodadas · 1x 21 de cara · chegou a 160");
    expect(myChips(undefined)).toEqual([]);
    expect(myChips(s)).toHaveLength(3);
  });
  it("o total mostra os dois valores enquanto o ás ainda pode ser 1 ou 11", () => {
    expect([totalLabel(cards("A 5")), totalLabel(cards("A 5"), true), totalLabel(cards("A K")), totalLabel(cards("A 5 K")), totalLabel(cards("10 9 5"))]).toEqual(["16 ou 6", "16", "21", "16", "24"]);
  });
  it("lista de nomes", () => {
    expect([listNames([]), listNames(["Ana"]), listNames(["Ana", "Bia"]), listNames(["Ana", "Bia", "Caio"])]).toEqual(["", "Ana", "Ana e Bia", "Ana, Bia e Caio"]);
  });
  it("nenhum texto usa travessão", () => {
    const all = [...Object.values(VINTEUM_ERROR_LABEL), standingLine(s), ...myChips(s)].join(" ");
    expect(all).not.toMatch(/[–—]/);
  });
});

describe("contra bots, pelo link", () => {
  it("lê bots, nível e rodadas, com limites", () => {
    expect(parseBotsSetup({})).toBeUndefined();
    expect(parseBotsSetup({ bots: "3", level: "hard", rounds: "12" })).toEqual({ bots: 3, level: "hard", rounds: 12 });
    expect(parseBotsSetup({ bots: "99", level: "x", rounds: "7" })).toEqual({ bots: MAX_PLAYERS - 1, level: "medium", rounds: DEFAULT_ROUNDS });
    expect(MAX_BOTS).toBe(5);
  });
  it("manda as rodadas antes, os bots e o começo", () => {
    expect(botsSetupMessages({ bots: 2, level: "easy", rounds: 5 })).toEqual([{ type: "set_rounds", rounds: 5 }, { type: "add_bot", level: "easy" }, { type: "add_bot", level: "easy" }, { type: "start" }]);
  });
});
