import { describe, expect, it } from "vitest";
import { createLobby, joinLobby, pickWord, type RabiscoState, type Result, startGame, submitGuess, timeUp, toView } from "@/lib/rabisco/engine";
import { RULES } from "./rules";
import { statusOf } from "./status";

const good = (r: Result): RabiscoState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const lobby = ["Ana", "Bia", "Caio"].reduce((s, id) => good(joinLobby(s, { id, name: id })), createLobby());
const started = good(startGame(lobby, () => 0.3, 0));
const drawing = good(pickWord(started, "Ana", started.turn!.card[0], 0));
const word = toView(drawing, "Ana").word!.text;
const text = (s: RabiscoState, me: string) => statusOf(toView(s, me), me).text;

describe("a linha de status", () => {
  it("diz o que cada um deve fazer", () => {
    expect([text(started, "Ana"), text(started, "Bia")]).toEqual(["Sua vez! Escolha o que desenhar", "Ana está escolhendo a palavra"]);
    expect([text(drawing, "Bia"), text(drawing, "Eva")]).toEqual(["O que Ana está desenhando?", "Ana está desenhando"]);
    const one = good(submitGuess(drawing, "Bia", word, 5000));
    expect([text(one, "Bia"), text(one, "Ana")]).toEqual(["Você acertou! +10", "1 de 2 já acertou"]);
    expect(text(one, "Caio")).not.toContain(word);
    expect([text(good(timeUp(one)), "Caio"), text(good(timeUp(drawing)), "Caio")]).toEqual(["Acabou o tempo!", "Ninguém acertou!"]);
    const gone = { ...drawing, players: drawing.players.map((p) => (p.id === "Ana" ? { ...p, connected: false } : p)) };
    expect(text(gone, "Bia")).toBe("Ana caiu, esperando voltar...");
  });
  it("as regras não usam travessão", () => {
    expect(RULES.map((r) => r.title + r.text).join("")).not.toMatch(/[—–]/);
  });
});
