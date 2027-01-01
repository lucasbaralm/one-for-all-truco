import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { diffWith } from "@/lib/roomkit/feed";
import { joinSeat } from "@/lib/roomkit/seats";
import { FIELDS, FIELD_IDS, MAX_PLAYERS, type MinasEvent, type MinasState, type MinasView, createLobby, newPlayer, startGame, toView } from "./engine";
import { MINAS_ERROR_LABEL, clockLabel, minasLines, myChips, resultLabel, standingLine } from "./feed";
import { MIN_SQUARE, squareSize, stepFrom, tapOn } from "./layout";
import { MAX_BOTS, botsSetupMessages, parseBotsSetup } from "./setup";

function view(events: MinasEvent[] = [], patch: Partial<MinasView> = {}): MinasView {
  let s = createLobby();
  for (const name of ["Ana", "Bia"]) s = (joinSeat(s, { id: name, name }, MAX_PLAYERS, newPlayer) as { ok: true; state: MinasState }).state;
  const g = startGame(s, mulberry32(1), 0);
  if (!g.ok) throw new Error();
  return { ...toView(g.state, "Ana"), events, eventSeq: 5, ...patch };
}
const all: MinasEvent[] = [{ t: "start" }, { t: "boom", p: "Ana" }, { t: "half", p: "Bia" }, { t: "end", p: "Ana" }];

describe("histórico", () => {
  it("fala com quem está olhando, sem dizer onde estava a mina", () => {
    const lines = minasLines(view(all), "Ana").map((l) => l.text);
    expect(lines).toEqual(["▶️ Sítio: 26 minas, o mesmo campo pra todos", "💥 Você pisou numa mina", "🏃 Bia passou da metade", "🏆 Você venceu!"]);
    expect(minasLines(view(all), "Bia").map((l) => l.tone)).toEqual(["info", "info", "special", "special"]);
  });
  it("recarregar no meio não repete, e quem cai aparece", () => {
    const boom = view([{ t: "boom", p: "Bia" }]);
    expect(diffWith(minasLines, null, boom, "Ana")).toEqual({ reset: true, items: [] });
    const next = { ...boom, eventSeq: 6, events: [], players: boom.players.map((p) => (p.id === "Bia" ? { ...p, connected: false } : p)) };
    expect(diffWith(minasLines, boom, next, "Ana").items.map((l) => l.text)).toEqual(["📡 Bia desconectou"]);
    expect(diffWith(minasLines, boom, boom, "Ana").items).toEqual([]);
  });
});

describe("textos", () => {
  it("números do fim", () => {
    const s = { playerId: "Ana", name: "Ana", percent: 87, booms: 1, flags: 3 };
    expect([resultLabel(s), standingLine(s), standingLine({ ...s, booms: 0 }), standingLine({ ...s, booms: 2 })]).toEqual(["87% do campo", "pisou em 1 mina", "não pisou em nenhuma mina", "pisou em 2 minas"]);
    expect(myChips(s, 65_400)).toEqual(["🧭 87% aberto", "💥 1 mina", "⏱️ 1:05"]);
    expect(myChips(undefined, 0)).toEqual([]);
    expect([clockLabel(0), clockLabel(599_999), clockLabel(600_000)]).toEqual(["0:00", "9:59", "10:00"]);
  });
  it("sem travessão em nada que o jogador lê", () => {
    const texts = [...Object.values(MINAS_ERROR_LABEL), ...minasLines(view(all), "Ana").map((l) => l.text), ...FIELD_IDS.map((f) => FIELDS[f].label)];
    expect(texts.filter((t) => /[–—]/.test(t))).toEqual([]);
  });
});

describe("contra bots pela URL", () => {
  it("lê e limita o que veio", () => {
    expect(parseBotsSetup({})).toBeUndefined();
    expect(parseBotsSetup({ bots: "2", level: "hard", field: "large" })).toEqual({ bots: 2, level: "hard", field: "large" });
    expect(parseBotsSetup({ bots: "99", level: "x", field: "toString" })).toEqual({ bots: MAX_BOTS, level: "medium", field: "medium" });
    expect(parseBotsSetup({ bots: "abc" })!.bots).toBe(1);
  });
  it("campo, bots e começar, nessa ordem", () => {
    expect(botsSetupMessages({ bots: 2, level: "easy", field: "small" }).map((m) => m.type)).toEqual(["set_field", "add_bot", "add_bot", "start"]);
  });
});

describe("o campo na tela", () => {
  it("as casas enchem o espaço sem passar dele, e nunca ficam menores que o dedo aguenta", () => {
    for (const f of FIELD_IDS) {
      const { cols, rows } = FIELDS[f];
      for (const [w, h] of [[1100, 600], [900, 520], [340, 430], [390, 560], [700, 700]]) {
        const size = squareSize(cols, rows, w, h);
        expect(size).toBeGreaterThanOrEqual(MIN_SQUARE);
        expect([size * cols <= w, size * rows <= h]).toEqual([true, true]);
      }
    }
    expect(squareSize(16, 14, 200, 200)).toBe(MIN_SQUARE);
    expect(squareSize(9, 9, 3000, 3000)).toBe(54);
    expect(squareSize(16, 14, 340, 430, true)).toBe(34);
  });
  it("as setas andam e param na borda", () => {
    expect(["ArrowUp", "ArrowLeft", "ArrowRight", "ArrowDown", "x"].map((k) => stepFrom(0, 9, 9, k))).toEqual([0, 0, 1, 9, 0]);
    expect(["ArrowUp", "ArrowLeft", "ArrowRight", "ArrowDown"].map((k) => stepFrom(80, 9, 9, k))).toEqual([71, 79, 80, 80]);
  });
  it("o que cada toque faz", () => {
    // row 0: closed, "1", flag; everything else open and empty but 9 (closed) and 10 ("2")
    const squares = `?1f${"0".repeat(6)}?2${"0".repeat(70)}`;
    expect(tapOn("small", squares, 0, false)).toEqual({ do: "open" });
    expect(tapOn("small", squares, 0, true)).toEqual({ do: "flag" });
    expect(tapOn("small", squares, 2, false)).toBeNull();
    expect(tapOn("small", squares, 2, true)).toEqual({ do: "flag" });
    expect(tapOn("small", squares, 1, false)).toEqual({ do: "around" });
    expect(tapOn("small", squares, 10, false)).toEqual({ do: "hint", squares: [0, 9] });
    expect(tapOn("small", squares, 40, false)).toBeNull();
    expect(tapOn("small", squares, 500, false)).toBeNull();
  });
});
