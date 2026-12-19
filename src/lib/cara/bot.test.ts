import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/testing/clock";
import { BOT_GUESS_CHANCE, BOT_MIN_QUESTIONS, chooseBotMove } from "./bot";
import { QUESTION_IDEAS } from "./catalog";
import { ANSWERS, BOT_ID, CaraState, addBot, answer, ask, createLobby, joinLobby, startGame } from "./engine";
import type { Question } from "./engine";

const must = (r: { ok: true; state: CaraState } | { ok: false; error: string }): CaraState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

/** A match against the bot where it is the bot's turn to ask (deck anime or pokemon). */
function botToAsk(deck: "pokemon" | "anime" = "pokemon"): CaraState {
  let s = must(addBot(must(joinLobby(createLobby(), { id: "ana", name: "Ana" }))));
  s = { ...s, deck };
  s = must(startGame(s, mulberry32(9)));
  if (s.turnId === "ana") s = must(answer(must(ask(s, "ana", "É azul?")), BOT_ID, "no"));
  return s;
}

/** The bot asked `n` questions this round (answered by Ana), and it is its turn again. */
function afterBotQuestions(n: number): CaraState {
  let s = botToAsk();
  for (let i = 0; i < n; i++) {
    s = must(ask(s, BOT_ID, "Tem cauda?"));
    s = must(answer(s, "ana", "yes"));
    s = must(ask(s, "ana", "Tem asas?"));
    s = must(answer(s, BOT_ID, "no"));
  }
  return s;
}

describe("robô de teste", () => {
  it("responde Sim, Não ou Não sei ao acaso", () => {
    const s = must(ask({ ...botToAsk(), turnId: "ana" }, "ana", "É lendário?"));
    const rng = mulberry32(2);
    const seen = new Set(Array.from({ length: 60 }, () => (chooseBotMove(s, BOT_ID, rng) as { answer: string }).answer));
    expect([...seen].sort()).toEqual([...ANSWERS].sort());
  });

  it(`pergunta uma das ideias do baralho e só chuta depois de ${BOT_MIN_QUESTIONS} perguntas`, () => {
    for (const deck of ["pokemon", "anime"] as const) {
      const s = botToAsk(deck);
      const rng = mulberry32(5);
      for (let i = 0; i < 40; i++) {
        const move = chooseBotMove(s, BOT_ID, rng);
        expect(move?.type).toBe("ask");
        expect(QUESTION_IDEAS[deck]).toContain((move as { text: string }).text);
      }
    }
  });

  it("depois disso às vezes chuta: sempre uma carta do tabuleiro e nunca o próprio personagem", () => {
    const s = afterBotQuestions(BOT_MIN_QUESTIONS);
    const rng = mulberry32(11);
    const moves = Array.from({ length: 400 }, () => chooseBotMove(s, BOT_ID, rng)!);
    const guesses = moves.filter((m) => m.type === "guess") as { characterId: string }[];
    expect(guesses.length / moves.length).toBeGreaterThan(BOT_GUESS_CHANCE - 0.08);
    expect(guesses.length / moves.length).toBeLessThan(BOT_GUESS_CHANCE + 0.08);
    for (const g of guesses) {
      expect(s.round!.board).toContain(g.characterId);
      expect(g.characterId).not.toBe(s.round!.secrets[BOT_ID]);
    }
  });

  it("no chute livre não repete um chute que já errou", () => {
    const s = afterBotQuestions(BOT_MIN_QUESTIONS);
    const round = s.round!;
    const left = round.board.find((id) => id !== round.secrets[BOT_ID])!;
    const misses: Question[] = round.board.filter((id) => id !== round.secrets[BOT_ID] && id !== left).map((id) => ({ by: BOT_ID, text: "", answer: "miss", characterId: id }));
    const tried = { ...s, guessMode: "free" as const, round: { ...round, questions: [...round.questions, ...misses] } };
    const rng = mulberry32(3);
    for (let i = 0; i < 200; i++) {
      const move = chooseBotMove(tried, BOT_ID, rng)!;
      if (move.type === "guess") expect(move.characterId).toBe(left);
    }
  });

  it("fora da vez dele, ou fora da rodada, não faz nada", () => {
    const s = botToAsk();
    expect(chooseBotMove({ ...s, turnId: "ana" }, BOT_ID, Math.random)).toBeNull();
    expect(chooseBotMove({ ...s, phase: "round_end" }, BOT_ID, Math.random)).toBeNull();
  });
});
