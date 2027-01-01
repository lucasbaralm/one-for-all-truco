import { describe, expect, it } from "vitest";
import { diffWith } from "@/lib/roomkit/feed";
import { type MinigolfeEvent, type MinigolfeView, createLobby, newPlayer, toView } from "./engine";
import { MINIGOLFE_ERROR_LABEL, againstPar, minigolfeLines, myChips, resultLabel, scoreName, shortName, standingLine } from "./feed";
import { parseSetup, setupMessages } from "./setup";

const view = (events: MinigolfeEvent[], over: Partial<MinigolfeView> = {}): MinigolfeView => ({
  ...toView({ ...createLobby(), phase: "playing", course: ["passo", "patos", "caracol"], players: ["Ana", "Bia"].map((id) => newPlayer({ id, name: id, connected: true })), gameNumber: 1, eventSeq: 1, events }, null),
  ...over,
});
const say = (events: MinigolfeEvent[], me: string | null = "Ana") => minigolfeLines(view(events), me).map((l) => l.text);

describe("histórico do minigolfe", () => {
  it("cada acontecimento vira uma linha, e eu sou 'você'", () => {
    expect(say([{ t: "start" }, { t: "hole", no: 1 }])).toEqual(["▶️ Começou! 3 buracos, ganha quem der menos tacadas", "⛳ Buraco 2: Lago dos Patos (par 3)"]);
    expect(say([{ t: "ace", p: "Ana" }, { t: "holed", p: "Bia", strokes: 2 }])).toEqual(["🌟 Buraco em uma! Você acertou de primeira", "🏌️ Bia fechou com 2 tacadas"]);
    expect(say([{ t: "dive", p: "Bia" }, { t: "limit", p: "Ana" }, { t: "time", p: "Ana" }, { t: "time", p: "Bia" }])).toEqual([
      "💦 Bola na água! Bia perdeu uma tacada", "✋ Você chegou a 7 tacadas sem fechar", "⏰ O tempo acabou pra você", "⏰ O tempo acabou pra Bia",
    ]);
    expect(say([{ t: "won", p: "Ana", strokes: 2 }, { t: "won", p: null, strokes: 3 }, { t: "won", p: null, strokes: 8 }])).toEqual(["🚩 Você ganhou o buraco", "Buraco dividido, com 3 tacadas", "Ninguém fechou o buraco"]);
    expect(say([{ t: "end", p: "Bia" }, { t: "end", p: null }], null)).toEqual(["🏆 Bia venceu!", "🤝 Fim do campo: empate"]);
  });
  it("só conta o que é novo", () => {
    const a = view([{ t: "start" }]);
    const b = view([{ t: "ace", p: "Bia" }], { eventSeq: 2 });
    expect(diffWith(minigolfeLines, null, a, "Ana")).toMatchObject({ reset: true, items: [{ text: expect.stringContaining("Começou") }] });
    expect(diffWith(minigolfeLines, a, a, "Ana").items).toEqual([]);
    expect(diffWith(minigolfeLines, a, b, "Ana").items).toHaveLength(1);
  });
});

describe("textos do minigolfe", () => {
  it("o nome de cada resultado", () => {
    expect([1, 2, 3, 4, 6, 8].map((n) => scoreName(n, 3))).toEqual(["Buraco em uma!", "Uma abaixo do par!", "No par", "Uma acima do par", "3 acima do par", "Não fechou"]);
    expect(scoreName(2, 4)).toBe("Duas abaixo do par!");
    expect([againstPar(9, 9), againstPar(12, 9), againstPar(7, 9)]).toEqual(["par", "+3", "-2"]);
  });
  it("fim de jogo", () => {
    const s = { playerId: "Ana", name: "Ana", strokes: 8, won: 1, aces: 1, dives: 2 };
    expect(resultLabel(s)).toBe("8 tacadas");
    expect(standingLine(s, 9)).toBe("-1 · 1 buraco ganho · 1 de primeira");
    expect(myChips(s, 9)).toEqual(["🏌️ 8 tacadas (-1)", "🚩 1 buraco ganho", "🌟 1 de primeira", "💦 2 banhos"]);
    expect(myChips(undefined, 9)).toEqual([]);
    expect(standingLine({ ...s, won: 0, aces: 0 }, 9)).toBe("-1");
    expect([shortName({ name: "Robô Grama", bot: "easy" }), shortName({ name: "Robô Grama" })]).toEqual(["Grama", "Robô Grama"]);
  });
  it("sem travessão no que a pessoa lê", () => {
    for (const text of Object.values(MINIGOLFE_ERROR_LABEL)) expect(text).not.toMatch(/[—–]/);
  });
});

describe("link 'contra bots'", () => {
  it("lê e limita", () => {
    expect(parseSetup({})).toBeUndefined();
    expect(parseSetup({ bots: "3", level: "hard", holes: "9" })).toEqual({ bots: 3, level: "hard", holes: 9 });
    expect(parseSetup({ bots: "99", holes: "5" })).toEqual({ bots: 7, level: "medium", holes: 6 });
  });
  it("manda os buracos, os bots e o começar", () => {
    expect(setupMessages({ bots: 2, level: "easy", holes: 3 }).map((m) => m.type)).toEqual(["set_holes", "add_bot", "add_bot", "start"]);
  });
});
