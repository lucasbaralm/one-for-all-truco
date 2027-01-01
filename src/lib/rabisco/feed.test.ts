import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { RabiscoEvent, RabiscoState, Result, Standing, createLobby, joinLobby, pickWord, startGame, submitGuess, timeUp, toView } from "./engine";
import { describeRabiscoEvents, diffRabisco } from "./feed";
import { RABISCO_ERROR_LABEL } from "./protocol";
import { myChips, resultLabel, standingLine } from "./summary";

const good = (r: Result): RabiscoState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const lobby = ["Ana", "Bia", "Caio"].reduce((s, id) => good(joinLobby(s, { id, name: id })), createLobby());
const started = good(startGame(lobby, mulberry32(1), 0));
const drawing = good(pickWord(started, "Ana", started.turn!.card[0], 0));
const texts = (events: RabiscoEvent[], me: string | null) => describeRabiscoEvents(toView(started, me), events, { me }).map((l) => l.text);

describe("o histórico", () => {
  it("fala com quem está olhando", () => {
    expect(texts([{ t: "turn", n: 1, drawer: "Ana" }], "Ana")).toEqual(["✏️ Desenho 1: sua vez"]);
    expect(texts([{ t: "turn", n: 1, drawer: "Ana" }], "Bia")).toEqual(["✏️ Desenho 1: Ana vai desenhar"]);
    expect(texts([{ t: "wrong", p: "Bia", text: "bola", close: true }], "Bia")).toEqual(["Você: “bola” (quase!)"]);
    expect(texts([{ t: "solved", p: "Bia", points: 10, place: 1 }], null)).toEqual(["✅ Bia acertou primeiro: +10"]);
    expect(texts([{ t: "end", reason: "time", drawer: "Ana", word: "sol", solved: 0, drawerPoints: 0 }], null)).toEqual(["⏰ Tempo esgotado. Era “sol”"]);
    expect(texts([{ t: "end", reason: "away", drawer: "Ana", word: null, solved: 0, drawerPoints: 0 }], null)).toEqual(["📡 Ana saiu, desenho pulado."]);
  });
  it("anuncia o começo, não inventa passado ao recarregar e conta quem cai", () => {
    const first = diffRabisco(toView(lobby, "Bia"), toView(started, "Bia"), { me: "Bia" });
    expect([first.reset, first.items[0].text]).toEqual([true, "▶️ Partida começou: 6 desenhos"]);
    expect(diffRabisco(null, toView(drawing, "Bia"), { me: "Bia" })).toEqual({ reset: true, items: [] });
    const gone = { ...drawing, players: drawing.players.map((p) => (p.id === "Caio" ? { ...p, connected: false } : p)) };
    expect(diffRabisco(toView(drawing, "Bia"), toView(gone, "Bia"), { me: "Bia" }).items.map((i) => i.text)).toEqual(["📡 Caio desconectou"]);
  });
  it("a palavra não aparece nas linhas de quem ainda chuta", () => {
    const word = toView(drawing, "Ana").word!.text;
    const solved = good(submitGuess(drawing, "Bia", word, 5000));
    const lines = diffRabisco(toView(drawing, "Caio"), toView(solved, "Caio"), { me: "Caio" }).items.map((i) => i.text).join();
    expect(lines).toContain("Bia acertou primeiro");
    expect(lines).not.toContain(word);
    expect(diffRabisco(toView(solved, "Caio"), toView(good(timeUp(solved)), "Caio"), { me: "Caio" }).items[0].text).toContain(word);
  });
});

describe("os textos do fim", () => {
  const s: Standing = { playerId: "Ana", name: "Ana", score: 31, guessed: 3, first: 1, wrong: 2, drawn: 2, understood: 0 };
  it("placar e resumo", () => {
    expect(resultLabel(s)).toBe("31 pts");
    expect(standingLine(s)).toBe("acertou 3 (1 em primeiro) · desenhou 2, ninguém entendeu");
    expect(myChips(s)).toEqual(["🎯 3 palavras acertadas", "⚡ 1 vez em primeiro", "✏️ 2 desenhos", "💭 2 chutes errados"]);
    expect(myChips(undefined)).toEqual([]);
  });
  it("nenhum texto usa travessão", () => {
    expect(Object.values(RABISCO_ERROR_LABEL).join("") + standingLine(s) + myChips(s).join("")).not.toMatch(/[—–]/);
  });
});
