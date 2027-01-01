import { describe, expect, it } from "vitest";
import { createLobby, flip, joinLobby, startGame, toView } from "./engine";
import type { MemoriaEvent, MemoriaState, MemoriaView, Result } from "./engine";
import { diffMemoria } from "./feed";
import { botsSetupMessages, parseBotsSetup } from "./setup";
import { myChips, resultLabel, standingLine } from "./summary";

const ok = (r: Result): MemoriaState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const lobby = ["Ana", "Bia"].reduce((s, id) => ok(joinLobby(s, { id, name: id })), createLobby());
const started = { ...ok(startGame({ ...lobby, pairs: 8 }, { rng: () => 0, now: 0 })), board: Array.from({ length: 16 }, (_, i) => i % 8) };
const start = toView(started, "Ana");
const after = (events: MemoriaEvent[], patch: Partial<MemoriaView> = {}): MemoriaView => ({ ...start, eventSeq: start.eventSeq + 1, events, ...patch });
const texts = (prev: MemoriaView | null, next: MemoriaView, me: string | null = "Ana") => diffMemoria(prev, next, { me }).items.map((i) => i.text);

describe("histórico", () => {
  it("anuncia quem começa, e uma partida em andamento não inventa linhas", () => {
    expect(diffMemoria(toView(lobby, "Ana"), start, { me: "Ana" })).toMatchObject({ reset: true, items: [{ text: "▶️ 16 cartas na mesa. Você começa" }] });
    expect(texts(null, start, "Bia")).toEqual(["▶️ 16 cartas na mesa. Ana começa"]);
    expect(texts(null, after([{ t: "miss", p: "Bia" }]))).toEqual([]);
    expect(diffMemoria(start, toView(lobby, "Ana"), { me: "Ana" })).toEqual({ reset: true, items: [] });
  });
  it("par, sequência, erro e tempo; virar carta não vira linha", () => {
    expect(texts(start, after([{ t: "flip", p: "Ana", at: 8 }, { t: "pair", p: "Ana", face: 0, run: 1 }]))).toEqual(["🐶 Você fez um par"]);
    expect(texts(start, after([{ t: "pair", p: "Bia", face: 1, run: 3 }]))).toEqual(["🐱 Bia fez um par, 3 seguidos!"]);
    expect(texts(start, after([{ t: "pair", p: "Bia", face: 1, run: 1 }], { deck: "azulejos" }))).toEqual(["🔷 Bia fez um par"]);
    expect(texts(start, after([{ t: "miss", p: "Bia" }]))).toEqual(["Bia errou"]);
    expect(texts(start, after([{ t: "pass", p: "Ana" }]))).toEqual(["⏰ Você perdeu a vez"]);
    expect(texts(start, toView(ok(flip({ ...started, turn: 0 }, "Ana", 0, { rng: () => 0, now: 0 })), "Ana"))).toEqual([]);
  });
  it("quem cai, quem volta e quem vence", () => {
    const off = { ...start, players: start.players.map((p) => (p.id === "Bia" ? { ...p, connected: false } : p)) };
    expect(texts(start, off)).toEqual(["📡 Bia desconectou"]);
    expect(texts(off, start)).toEqual(["📡 Bia voltou pra partida"]);
    expect(texts(start, after([], { phase: "game_over", winnerId: "Bia" }))).toEqual(["🏆 Bia venceu!"]);
    expect(texts(start, after([], { phase: "game_over", winnerId: "Ana" }))).toEqual(["🏆 Você venceu!"]);
  });
});

describe("resumo", () => {
  const s = { playerId: "Ana", name: "Ana", pairs: 6, misses: 2, best: 3 };
  it("singular, plural e porcentagem", () => {
    expect([resultLabel(s), resultLabel({ ...s, pairs: 1 }), resultLabel({ ...s, pairs: 0 })]).toEqual(["6 pares", "1 par", "0 pares"]);
    expect(standingLine(s)).toBe("errou 2 vezes · 3 pares seguidos");
    expect(standingLine({ ...s, misses: 1, best: 1 })).toBe("errou 1 vez");
    expect(myChips(s)).toEqual(["🧠 6 pares", "🎯 75% de acerto", "🔥 3 seguidos"]);
    expect(myChips({ ...s, pairs: 0, misses: 0, best: 0 })).toEqual(["🧠 0 pares"]);
    expect(myChips(undefined)).toEqual([]);
  });
});

describe("contra bots pelo endereço", () => {
  it("lê o que vale e conserta o que não vale", () => {
    expect(parseBotsSetup({})).toBeUndefined();
    expect(parseBotsSetup({ bots: "2", level: "hard", deck: "azulejos", pairs: "24" })).toEqual({ bots: 2, level: "hard", deck: "azulejos", pairs: 24 });
    expect(parseBotsSetup({ bots: "99", level: "x", deck: "x", pairs: "7" })).toEqual({ bots: 5, level: "medium", deck: "bichos", pairs: 12 });
    expect(parseBotsSetup({ bots: "abc" })!.bots).toBe(1);
  });
  it("manda baralho e tamanho antes dos bots, e começa no fim", () => {
    expect(botsSetupMessages({ bots: 2, level: "easy", deck: "comidas", pairs: 8 }).map((m) => m.type)).toEqual(["set_deck", "set_pairs", "add_bot", "add_bot", "start"]);
  });
});
