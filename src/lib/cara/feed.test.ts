import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/testing/clock";
import { CaraState, answer, ask, createLobby, guess, joinLobby, passAloud, setGuessMode, setYesAgain, startGame, toView } from "./engine";
import { diffCara } from "./feed";
import { myChips, resultLabel, standingLine } from "./summary";
import { characterOf } from "./catalog";

const must = (r: { ok: true; state: CaraState } | { ok: false; error: string }) => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

function started(): CaraState {
  let s = createLobby();
  s = must(joinLobby(s, { id: "ana", name: "Ana" }));
  s = must(joinLobby(s, { id: "bia", name: "Bia" }));
  return must(startGame(s, mulberry32(5)));
}

describe("histórico", () => {
  it("anuncia a partida e a rodada; pergunta, resposta e chute viram linhas", () => {
    let s = started();
    const a = s.turnId!;
    const b = a === "ana" ? "bia" : "ana";
    const first = diffCara(null, toView(s, "ana"), { me: "ana" });
    expect(first.reset).toBe(true);
    expect(first.items.map((i) => i.text)).toEqual(["▶️ Partida começou: melhor de 3", `🎲 Rodada 1: ${a === "ana" ? "você começa perguntando" : "BIA começa perguntando".replace("BIA", "Bia")}`]);

    let prev = toView(s, "ana");
    s = must(ask(s, a, "É do tipo Fogo?"));
    let d = diffCara(prev, toView(s, "ana"), { me: "ana" });
    expect(d.items.map((i) => i.text)).toEqual([`❓ ${a === "ana" ? "Você" : "Bia"}: É do tipo Fogo?`]);

    prev = toView(s, "ana");
    s = must(answer(s, b, "yes"));
    d = diffCara(prev, toView(s, "ana"), { me: "ana" });
    expect(d.items[0].text).toBe(`✅ ${b === "ana" ? "Você" : "Bia"} respondeu SIM`);

    prev = toView(s, "ana");
    const wrong = s.round!.board.find((c) => c !== s.round!.secrets[a])!;
    s = must(guess(s, b, wrong, 0));
    d = diffCara(prev, toView(s, "ana"), { me: "ana" });
    expect(d.items[0].text).toBe(`💥 ${b === "ana" ? "Você" : "Bia"} chutou ${characterOf(wrong)!.name} e errou`);
    expect(d.items[1].text).toContain("levou a rodada (");
  });

  it("pergunta por voz vira uma linha dizendo quem passou a vez", () => {
    let s = started();
    const a = s.turnId!;
    const b = a === "ana" ? "bia" : "ana";
    const name = (id: string) => (id === "ana" ? "Você" : "Bia");
    let prev = toView(s, "ana");
    s = must(passAloud(s, b, 0));
    expect(diffCara(prev, toView(s, "ana"), { me: "ana" }).items.map((i) => i.text)).toEqual([`🎙️ ${name(b)} respondeu por voz a pergunta de ${name(a)}`]);
    prev = toView(s, "ana");
    s = must(passAloud(s, b, 1));
    expect(diffCara(prev, toView(s, "ana"), { me: "ana" }).items.map((i) => i.text)).toEqual([`🎙️ ${name(b)} perguntou por voz e passou a vez`]);
  });

  it("chute livre: o erro vira uma linha dizendo que a vez passou", () => {
    let s = createLobby();
    s = must(joinLobby(s, { id: "ana", name: "Ana" }));
    s = must(joinLobby(s, { id: "bia", name: "Bia" }));
    s = must(startGame(must(setGuessMode(s, "free")), mulberry32(5)));
    const a = s.turnId!;
    const b = a === "ana" ? "bia" : "ana";
    const wrong = s.round!.board.find((c) => c !== s.round!.secrets[b])!;
    const prev = toView(s, "ana");
    s = must(guess(s, a, wrong, 0));
    expect(diffCara(prev, toView(s, "ana"), { me: "ana" }).items.map((i) => i.text)).toEqual([`💨 ${a === "ana" ? "Você" : "Bia"} chutou ${characterOf(wrong)!.name} e errou: a vez passa`]);
  });

  it("Sim, pergunta de novo: a linha do Sim diz que quem perguntou continua", () => {
    let s = createLobby();
    s = must(joinLobby(s, { id: "ana", name: "Ana" }));
    s = must(joinLobby(s, { id: "bia", name: "Bia" }));
    s = must(startGame(must(setYesAgain(s, true)), mulberry32(5)));
    const a = s.turnId!;
    const b = a === "ana" ? "bia" : "ana";
    s = must(ask(s, a, "É azul?"));
    const prev = toView(s, "ana");
    s = must(answer(s, b, "yes"));
    const line = a === "ana" ? "✅ Bia respondeu SIM: você pergunta de novo" : "✅ Você respondeu SIM: Bia pergunta de novo";
    expect(diffCara(prev, toView(s, "ana"), { me: "ana" }).items.map((i) => i.text)).toEqual([line]);
  });

  it("recarregar no meio da partida não reconta o que já passou", () => {
    let s = started();
    s = must(ask(s, s.turnId!, "É azul?"));
    expect(diffCara(null, toView(s, "ana"), { me: "ana" })).toEqual({ reset: true, items: [] });
  });

  it("textos do fim de jogo", () => {
    const st = { playerId: "ana", name: "Ana", wins: 2, questions: 7, rightGuesses: 1, wrongGuesses: 1, roundsWon: 2 };
    expect(resultLabel(st)).toBe("2 rodadas");
    expect(standingLine(st)).toBe("7 perguntas · 1 chute certo · 1 chute errado");
    expect(myChips({ ...st, wins: 1, questions: 1, rightGuesses: 0, wrongGuesses: 0 })).toEqual(["🏅 1 rodada vencida", "❓ 1 pergunta"]);
  });
});
