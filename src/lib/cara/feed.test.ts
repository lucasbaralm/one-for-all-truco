import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/testing/clock";
import { CaraState, advanceRound, answer, ask, claimWalkover, createLobby, guess, joinLobby, passAloud, returnToLobby, setGuessMode, setPlayerConnected, setYesAgain, startGame, toView } from "./engine";
import { TIMING } from "./timing";
import { describeCaraEvents, diffCara } from "./feed";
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

describe("histórico: as linhas que faltavam", () => {
  const two = () => {
    let s = createLobby();
    s = must(joinLobby(s, { id: "ana", name: "Ana" }));
    s = must(joinLobby(s, { id: "bia", name: "Bia" }));
    return s;
  };
  const texts = (prev: CaraState, next: CaraState, me = "ana") => diffCara(toView(prev, me), toView(next, me), { me }).items.map((i) => i.text);

  it("quem desconecta e volta; nunca sobre mim mesmo", () => {
    const s = must(startGame(two(), mulberry32(5)));
    const gone = { ...s, players: s.players.map((p) => (p.id === "bia" ? { ...p, connected: false, awaySince: 0 } : p)) };
    expect(texts(s, gone)).toEqual(["📡 Bia desconectou"]);
    expect(texts(gone, s)).toEqual(["📡 Bia voltou pra partida"]);
    expect(texts(s, { ...s, players: s.players.map((p) => (p.id === "ana" ? { ...p, connected: false } : p)) })).toEqual([]);
  });

  it("W.O., fim de partida e vencedor do ponto de vista de cada um", () => {
    let s = must(startGame(two(), mulberry32(5)));
    s = setPlayerConnected(s, "bia", false, 0);
    const before = s;
    s = must(claimWalkover(s, "ana", TIMING.WALKOVER_MS));
    expect(texts(before, s)).toEqual(["🏳️ Você ficou com a vitória por W.O.", "🏆 Você venceu a partida!"]);
    expect(texts(before, s, "bia")).toEqual(["🏳️ Ana ficou com a vitória por W.O.", "🏆 Ana venceu a partida!"]);
  });

  it("chute certo e rodada do ponto de vista de quem perdeu; quem começa a rodada", () => {
    let s = must(startGame(two(), mulberry32(5)));
    const a = s.turnId!;
    const b = a === "ana" ? "bia" : "ana";
    const prev = s;
    s = must(guess(s, a, s.round!.secrets[b], 0));
    const seenByB = diffCara(toView(prev, b), toView(s, b), { me: b }).items;
    const aName = a === "ana" ? "Ana" : "Bia";
    expect(seenByB.map((i) => i.text)).toEqual([`🎯 ${aName} chutou ${characterOf(s.round!.secrets[b])!.name} e acertou!`, `🏅 ${aName} levou a rodada (${a === "ana" ? "1 x 0" : "0 x 1"})`]);
    expect(seenByB.map((i) => i.tone)).toEqual(["special", "special"]);
    const next = must(advanceRound(s, mulberry32(2)));
    expect(diffCara(toView(s, a), toView(next, a), { me: a }).items.map((i) => i.text)).toEqual([`🎲 Rodada 2: ${b === "ana" ? "Ana" : "Bia"} começa perguntando`]);
  });

  it("'Não sei' para a minha pergunta não é boa notícia; nomes e personagens desconhecidos não quebram a linha", () => {
    let s = must(startGame(two(), mulberry32(5)));
    const a = s.turnId!;
    const b = a === "ana" ? "bia" : "ana";
    s = must(ask(s, a, "É azul?"));
    const prev = s;
    s = must(answer(s, b, "unsure"));
    expect(diffCara(toView(prev, a), toView(s, a), { me: a }).items[0].tone).toBe("info");
    const odd = describeCaraEvents({ players: [] }, [{ t: "guess", p: "ghost", character: "nada", correct: false }, { t: "miss", p: "ghost", character: "nada" }], { me: "ana" });
    expect(odd.map((i) => i.text)).toEqual(["💥 Alguém chutou ? e errou", "💨 Alguém chutou ? e errou: a vez passa"]);
  });

  it("voltar pro lobby limpa o histórico; uma partida nova é anunciada de novo", () => {
    let s = must(startGame(two(), mulberry32(5)));
    const a = s.turnId!;
    s = must(guess(s, a, s.round!.secrets[a === "ana" ? "bia" : "ana"], 0));
    const inLobby = returnToLobby(s);
    expect(diffCara(toView(s, "ana"), toView(inLobby, "ana"), { me: "ana" })).toEqual({ reset: true, items: [] });
    const again = must(startGame(inLobby, mulberry32(9)));
    const d = diffCara(toView(inLobby, "ana"), toView(again, "ana"), { me: "ana" });
    expect(d.reset).toBe(true);
    expect(d.items[0].text).toBe("▶️ Partida começou: melhor de 3");
  });
});

describe("textos do fim de jogo: cantos", () => {
  it("sem linha pra quem só assistiu; chutes aparecem só quando houve", () => {
    expect(myChips(undefined)).toEqual([]);
    const st = { playerId: "ana", name: "Ana", wins: 0, questions: 0, rightGuesses: 2, wrongGuesses: 3, roundsWon: 0 };
    expect(myChips(st)).toEqual(["🏅 0 rodadas vencidas", "❓ 0 perguntas", "🎯 2 chutes certos", "💥 3 chutes errados"]);
    expect(standingLine({ ...st, rightGuesses: 0, wrongGuesses: 0, questions: 1 })).toBe("1 pergunta");
    expect(resultLabel({ ...st, wins: 1 })).toBe("1 rodada");
  });
});
