import { describe, expect, it } from "vitest";
import { diffWith } from "@/lib/roomkit/feed";
import type { Standing, TriviaView } from "./engine";
import { drawLabel, myChips, resultLabel, standingLine, triviaLines } from "./feed";
import { DEFAULT_SETTINGS, botsSetupMessages, parseBotsSetup, settingsQuery } from "./setup";

const view = (over: Partial<TriviaView> = {}) =>
  ({ phase: "reveal", count: 10, gameNumber: 1, eventSeq: 2, events: [], players: ["ana", "bia"].map((id) => ({ id, name: id === "ana" ? "Ana" : "Bia", connected: true })), ...over }) as unknown as TriviaView;
const texts = (v: TriviaView, me: string | null = "ana") => triviaLines(v, me).map((l) => [l.text, l.tone]);

describe("histórico", () => {
  it("resposta com quem acertou", () => {
    const reveal = (hits: { p: string; gain: number }[]) => view({ events: [{ t: "reveal", no: 3, answer: "Lua", hits }] });
    expect(texts(reveal([{ p: "bia", gain: 1050 }, { p: "ana", gain: 700 }]))).toEqual([["3. Lua. Acertaram: Bia (+1.050), Você (+700)", "good"]]);
    expect(texts(reveal([{ p: "bia", gain: 900 }]))).toEqual([["3. Lua. Acertou: Bia (+900)", "info"]]);
    expect(texts(reveal([]))).toEqual([["3. Lua. Ninguém acertou", "bad"]]);
  });
  it("sequência, liderança e começo", () => {
    expect(texts(view({ events: [{ t: "streak", p: "ana", n: 3 }, { t: "lead", p: "bia" }] }))).toEqual([["🔥 Você: 3 acertos seguidos", "special"], ["👑 Bia assumiu a liderança", "special"]]);
    const d = diffWith(triviaLines, null, view({ phase: "ready", events: [{ t: "start" }] }), "ana");
    expect([d.reset, d.items.map((i) => i.text)]).toEqual([true, ["🎬 Valendo! 10 perguntas, a última vale o dobro"]]);
  });
});

describe("textos do fim", () => {
  const s = (name: string, score: number, over: Partial<Standing> = {}): Standing => ({ playerId: name, name, score, hits: 4, bestStreak: 3, fastest: 1234, ...over });
  it("pontos, acertos, sequência e a resposta mais rápida", () => {
    expect(resultLabel(s("Ana", 12345))).toBe("12.345 pontos");
    expect(resultLabel(s("Ana", 1))).toBe("1 ponto");
    expect(standingLine(s("Ana", 900), 10)).toBe("4 de 10 · 3 seguidas · mais rápida em 1,2 s");
    expect(standingLine(s("Ana", 0, { hits: 0, bestStreak: 0, fastest: null }), 10)).toBe("0 de 10");
    expect(myChips(s("Ana", 900), 10)).toEqual(["💡 900 pontos", "✅ 4 de 10 certas", "🔥 3 seguidas", "⚡ 1,2 s"]);
    expect(myChips(undefined, 10)).toEqual([]);
  });
  it("empate só quando dividem o primeiro lugar", () => {
    expect(drawLabel([s("Ana", 9), s("Bia", 8)])).toBeNull();
    expect(drawLabel([s("Ana", 9), s("Bia", 9), s("Caio", 1)])).toBe("Empate entre Ana e Bia");
    expect(drawLabel([s("Ana", 9), s("Bia", 9), s("Caio", 9)])).toBe("Empate entre Ana, Bia e Caio");
    expect(drawLabel([s("Ana", 0), s("Bia", 0)])).toBe("Ninguém pontuou: empate geral");
  });
});

describe("link contra bots", () => {
  it("lê os ajustes e corrige o que vier torto", () => {
    expect(parseBotsSetup({})).toBeUndefined();
    expect(parseBotsSetup({ bots: "4", level: "hard", themes: "musica.brasil", count: "5", seconds: "20" })).toEqual({ bots: 4, level: "hard", themes: ["brasil", "musica"], count: 5, seconds: 20 });
    expect(parseBotsSetup({ bots: "99", themes: "x.y", count: "7", seconds: "abc" })).toEqual({ bots: 9, level: "medium", ...DEFAULT_SETTINGS });
  });
  it("o link que a tela monta volta igual, e a sala recebe tudo antes de começar", () => {
    const wanted = { themes: ["ciencia", "comida"] as const, count: 15, seconds: 10 };
    const params = Object.fromEntries(new URLSearchParams(`bots=2&level=easy${settingsQuery({ ...wanted, themes: [...wanted.themes] })}`));
    const setup = parseBotsSetup(params)!;
    expect(setup).toEqual({ bots: 2, level: "easy", ...wanted });
    expect(botsSetupMessages(setup).map((m) => m.type)).toEqual(["set_themes", "set_count", "set_seconds", "add_bot", "add_bot", "start"]);
  });
});
