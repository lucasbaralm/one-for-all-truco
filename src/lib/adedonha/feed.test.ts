import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { advanceRound, beginWriting, callStop, finishReview, lockAnswers, setPlayerConnected, startGame, timeUp, toView } from "./engine";
import { describeAdedonhaEvents, diffAdedonha, joinNames } from "./feed";
import { lobby, must, reviewing, writing } from "./testKit";

const texts = (items: { text: string }[]) => items.map((i) => i.text);
const v = (s: Parameters<typeof toView>[0], who: string) => toView(s, who);

describe("diffAdedonha", () => {
  it("lobby limpa a lista", () => {
    expect(diffAdedonha(null, v(lobby(["a", "b"]), "a"), { me: "a" })).toEqual({ reset: true, items: [] });
  });

  it("partida nova anuncia o começo; a letra vira linha quando aparece", () => {
    const drawing = must(startGame(lobby(["a", "b"], { rounds: 3 }), mulberry32(1), 0)).state;
    const first = diffAdedonha(null, v(drawing, "a"), { me: "a" });
    expect(first.reset).toBe(true);
    expect(texts(first.items)).toEqual(["▶️ Partida começou: 3 rodadas, 3 categorias"]);
    const w = must(beginWriting(drawing, 0)).state;
    expect(texts(diffAdedonha(v(drawing, "a"), v(w, "a"), { me: "a" }).items)).toEqual([`🔤 Letra ${w.round!.letter} (rodada 1)`]);
  });

  it("recarregar no meio da partida não inventa histórico", () => {
    expect(diffAdedonha(null, v(writing(), "a"), { me: "a" })).toEqual({ reset: true, items: [] });
  });

  it("STOP de alguém, o meu, e o tempo esgotado", () => {
    const w = writing({ letter: "B", answers: { a: { nome: "Bia", animal: "Boi", cor: "Bege" } } });
    const stopped = must(callStop(w, "a", 1, 0)).state;
    expect(texts(diffAdedonha(v(w, "b"), v(stopped, "b"), { me: "b" }).items)).toEqual(["🛑 A gritou STOP!"]);
    expect(texts(diffAdedonha(v(w, "a"), v(stopped, "a"), { me: "a" }).items)).toEqual(["🛑 Você gritou STOP!"]);
    const time = must(timeUp(w, 0)).state;
    expect(texts(diffAdedonha(v(w, "b"), v(time, "b"), { me: "b" }).items)).toEqual(["⏰ Tempo esgotado"]);
    expect(texts(diffAdedonha(v(time, "b"), v(must(lockAnswers(time, 0)).state, "b"), { me: "b" }).items)).toEqual(["📋 Conferência: marque o que não vale"]);
  });

  it("anulada e os pontos da rodada de cada um", () => {
    const r = reviewing({
      letter: "M",
      answers: { a: { animal: "Macaco" }, b: { animal: "Mula", nome: "Marta" }, c: { animal: "Mico" } },
      flags: { a: { animal: ["b", "c"] } },
    });
    const done = must(finishReview(r, 0)).state;
    expect(texts(diffAdedonha(v(r, "b"), v(done, "b"), { me: "b" }).items)).toEqual([
      "🚫 Resposta de A em Animal anulada",
      "⭐ Você fez 20 nesta rodada",
      "⭐ C fez 10 nesta rodada",
      "⭐ A fez 0 nesta rodada",
    ]);
    expect(texts(diffAdedonha(v(r, "a"), v(done, "a"), { me: "a" }).items)[0]).toBe("🚫 Sua resposta em Animal foi anulada");
  });

  it("desconexão e volta de uma pessoa (menos eu)", () => {
    const base = writing();
    const gone = setPlayerConnected(base, "b", false);
    expect(texts(diffAdedonha(v(base, "a"), v(gone, "a"), { me: "a" }).items)).toEqual(["📡 B desconectou (as respostas continuam valendo)"]);
    expect(texts(diffAdedonha(v(gone, "a"), v(base, "a"), { me: "a" }).items)).toEqual(["📡 B voltou pra partida"]);
    expect(diffAdedonha(v(base, "b"), v(gone, "b"), { me: "b" }).items).toEqual([]);
  });

  it("fim de jogo: o vencedor, ou o empate", () => {
    const r = reviewing({ letter: "M", settings: { rounds: 3 }, answers: { a: { nome: "Marta" } } });
    const last = { ...must(finishReview(r, 0)).state, roundNo: 3 };
    const over = must(advanceRound(last, mulberry32(1), 0)).state;
    expect(texts(diffAdedonha(v(last, "a"), v(over, "a"), { me: "a" }).items)).toEqual(["🏆 Você venceu!"]);
    expect(texts(diffAdedonha(v(last, "b"), v(over, "b"), { me: "b" }).items)).toEqual(["🏆 A venceu!"]);
    const tie = { ...over, standings: over.standings!.map((s) => ({ ...s, rank: 1 })) };
    expect(texts(diffAdedonha(v(last, "c"), v(tie, "c"), { me: "c" }).items)).toEqual(["🏆 Empate no 1º lugar: A, B e você!"]);
  });

  it("nada novo = nada na lista; nenhum texto usa travessão", () => {
    const view = v(writing(), "b");
    expect(diffAdedonha(view, view, { me: "b" })).toEqual({ reset: false, items: [] });
    const all = describeAdedonhaEvents(view, [
      { t: "round", n: 1, letter: "M" },
      { t: "stop", p: "a" },
      { t: "time" },
      { t: "review" },
      { t: "annulled", p: "a", c: "nome" },
      { t: "scored", p: "a", points: 30 },
    ], { me: "b" });
    for (const line of texts(all)) expect(line).not.toMatch(/[–—]| - /);
  });
});

describe("joinNames", () => {
  it("junta com vírgula e 'e'", () => {
    expect(joinNames(["Ana"])).toBe("Ana");
    expect(joinNames(["Ana", "Bia"])).toBe("Ana e Bia");
    expect(joinNames(["Ana", "Bia", "Caio"])).toBe("Ana, Bia e Caio");
  });
});
