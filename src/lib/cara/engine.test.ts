import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/testing/clock";
import { DECK_IDS, DeckId, deckPool } from "./catalog";
import {
  BOARD_SIZE,
  BOT_ID,
  CaraState,
  MAX_QUESTION_CHARS,
  addBot,
  advanceRound,
  answer,
  ask,
  canClaimWalkover,
  claimWalkover,
  createLobby,
  flip,
  guess,
  joinLobby,
  markReady,
  passAloud,
  refreshClocks,
  removePlayer,
  resetFlips,
  returnToLobby,
  sample,
  setBestOf,
  setDeck,
  setGuessMode,
  setYesAgain,
  setPlayerConnected,
  startGame,
  toView,
  winsNeeded,
} from "./engine";
import { TIMING } from "./timing";

const must = (r: { ok: true; state: CaraState } | { ok: false; error: string }): CaraState => {
  if (!r.ok) throw new Error(`esperava ok, veio ${r.error}`);
  return r.state;
};

function lobby(names = ["ana", "bia"]): CaraState {
  let s = createLobby();
  for (const n of names) s = must(joinLobby(s, { id: n, name: n.toUpperCase() }));
  return s;
}

/** A match started with a fixed seed; `starter` = who asks first. */
function started(seed = 7, bestOf = 3, deck: DeckId = "pokemon") {
  let s = lobby();
  s = must(setBestOf(s, bestOf));
  s = must(setDeck(s, deck));
  return must(startGame(s, mulberry32(seed)));
}

const otherOf = (s: CaraState, id: string) => s.players.find((p) => p.id !== id)!.id;
const secretOf = (s: CaraState, id: string) => s.round!.secrets[id];
const wrongFor = (s: CaraState, guesser: string) => s.round!.board.find((c) => c !== secretOf(s, otherOf(s, guesser)))!;

describe("lobby", () => {
  it("cabem 2 jogadores; o 3º é recusado; quem volta reconecta; o primeiro é o host", () => {
    let s = lobby();
    expect(s.hostId).toBe("ana");
    expect(joinLobby(s, { id: "caio", name: "CAIO" })).toEqual({ ok: false, error: "room_full" });
    s = setPlayerConnected(s, "bia", false, 100);
    expect(s.players[1].awaySince).toBe(100);
    s = must(joinLobby(s, { id: "bia", name: "Bia" }));
    expect(s.players[1]).toMatchObject({ connected: true, awaySince: null, name: "Bia" });
  });

  it("baralho e melhor de N só aceitam valores válidos, e só no lobby", () => {
    const s = lobby();
    expect(setDeck(s, "yugioh")).toEqual({ ok: false, error: "bad_deck" });
    expect(setBestOf(s, 4)).toEqual({ ok: false, error: "bad_best_of" });
    expect(must(setDeck(s, "anime")).deck).toBe("anime");
    expect(must(setBestOf(s, 5)).bestOf).toBe(5);
    const playing = started();
    expect(setDeck(playing, "anime")).toEqual({ ok: false, error: "not_in_lobby" });
  });

  it("precisa de exatamente 2 pra começar", () => {
    expect(startGame(lobby(["ana"]), mulberry32(1))).toEqual({ ok: false, error: "not_enough_players" });
  });

  it("melhor de 1/3/5 = 1/2/3 vitórias", () => {
    expect([1, 3, 5].map(winsNeeded)).toEqual([1, 2, 3]);
  });
});

describe("modo de chute", () => {
  it("o clássico é chute único; só no lobby, só valores válidos; a revanche mantém a escolha", () => {
    let s = lobby();
    expect(s.guessMode).toBe("single");
    expect(setGuessMode(s, "talvez")).toEqual({ ok: false, error: "bad_guess_mode" });
    s = must(setGuessMode(s, "free"));
    expect(toView(s, "ana").guessMode).toBe("free");
    const playing = must(startGame(s, mulberry32(2)));
    expect(setGuessMode(playing, "single")).toEqual({ ok: false, error: "not_in_lobby" });
    expect(returnToLobby(playing).guessMode).toBe("free");
    // a room saved before the setting existed plays the classic rule
    const { guessMode: _, ...old } = playing;
    void _;
    expect(toView(old as CaraState, "ana").guessMode).toBe("single");
  });

  it("chute livre: errar passa a vez, fica no histórico da rodada e vira a carta só pra quem chutou", () => {
    let s = must(startGame(must(setGuessMode(lobby(), "free")), mulberry32(7)));
    const a = s.turnId!;
    const b = otherOf(s, a);
    const wrong = wrongFor(s, a);
    s = must(guess(s, a, wrong, 0));
    expect(s).toMatchObject({ phase: "playing", turnId: b, step: "ask" });
    expect(s.round!.questions).toEqual([{ by: a, text: "", answer: "miss", characterId: wrong }]);
    expect(s.round!.down[a]).toEqual([wrong]);
    expect(s.round!.down[b]).toEqual([]);
    expect(s.players.every((p) => p.wins === 0)).toBe(true);
    expect(s.stats[a].wrongGuesses).toBe(1);
    expect(s.events).toEqual([{ t: "miss", p: a, character: wrong }]);
    // b asks, a answers; a cannot guess the same card again, but a right guess still takes the round
    s = must(answer(must(ask(s, b, "É azul?")), a, "no"));
    expect(guess(s, a, wrong, 0)).toEqual({ ok: false, error: "already_guessed" });
    s = must(guess(s, a, secretOf(s, b), 0));
    expect(s).toMatchObject({ phase: "round_end", round: { winnerId: a, guess: { by: a, correct: true } } });
  });

  it("chute livre: uma carta já virada continua virada (não duplica)", () => {
    let s = must(startGame(must(setGuessMode(lobby(), "free")), mulberry32(8)));
    const a = s.turnId!;
    const wrong = wrongFor(s, a);
    s = must(flip(s, a, wrong, true));
    s = must(guess(s, a, wrong, 0));
    expect(s.round!.down[a]).toEqual([wrong]);
  });
});

describe("Sim, pergunta de novo", () => {
  it("desligado por padrão; só no lobby, só verdadeiro ou falso; a revanche mantém", () => {
    let s = lobby();
    expect(s.yesAgain).toBe(false);
    expect(setYesAgain(s, "sim")).toEqual({ ok: false, error: "bad_yes_again" });
    s = must(setYesAgain(s, true));
    expect(toView(s, "bia").yesAgain).toBe(true);
    const playing = must(startGame(s, mulberry32(2)));
    expect(setYesAgain(playing, false)).toEqual({ ok: false, error: "not_in_lobby" });
    expect(returnToLobby(playing).yesAgain).toBe(true);
    const { yesAgain: _, ...old } = playing;
    void _;
    expect(toView(old as CaraState, "ana").yesAgain).toBe(false);
  });

  it("ligado: um Sim deixa a vez com quem perguntou (de novo e de novo); Não e Não sei passam a vez", () => {
    let s = must(startGame(must(setYesAgain(lobby(), true)), mulberry32(7)));
    const a = s.turnId!;
    const b = otherOf(s, a);
    s = must(answer(must(ask(s, a, "É azul?")), b, "yes"));
    expect(s).toMatchObject({ turnId: a, step: "ask" });
    s = must(answer(must(ask(s, a, "Tem asas?")), b, "yes"));
    expect(s).toMatchObject({ turnId: a, step: "ask" });
    s = must(answer(must(ask(s, a, "É lendário?")), b, "unsure"));
    expect(s).toMatchObject({ turnId: b, step: "ask" });
    s = must(answer(must(ask(s, b, "Tem cauda?")), a, "no"));
    expect(s).toMatchObject({ turnId: a, step: "ask" });
    // after a Sim the asker may also guess
    s = must(answer(must(ask(s, a, "É do tipo Fogo?")), b, "yes"));
    expect(must(guess(s, a, secretOf(s, b), 0)).phase).toBe("round_end");
  });

  it("desligado: um Sim passa a vez como sempre", () => {
    let s = started();
    const a = s.turnId!;
    s = must(answer(must(ask(s, a, "É azul?")), otherOf(s, a), "yes"));
    expect(s.turnId).toBe(otherOf(s, a));
  });
});

describe("robô de teste", () => {
  it("senta na vaga livre, só no lobby e só um; nunca vira host; conta como conectado", () => {
    let s = must(joinLobby(createLobby(), { id: "ana", name: "ANA" }));
    s = must(addBot(s));
    expect(s.players[1]).toMatchObject({ id: BOT_ID, name: "Robô (teste)", connected: true });
    expect(s.hostId).toBe("ana");
    expect(addBot(s)).toEqual({ ok: false, error: "no_seat_for_bot" });
    expect(joinLobby(s, { id: "bia", name: "BIA" })).toEqual({ ok: false, error: "room_full" });
    expect(addBot(lobby())).toEqual({ ok: false, error: "no_seat_for_bot" });
    const playing = must(startGame(s, mulberry32(3)));
    expect(addBot(playing)).toEqual({ ok: false, error: "not_in_lobby" });
    expect(toView(playing, "ana").players.map((p) => p.bot)).toEqual([false, true]);
  });

  it("quem sai do lobby deixando só o robô esvazia a sala; tirar o robô abre a vaga de novo", () => {
    const s = must(addBot(must(joinLobby(createLobby(), { id: "ana", name: "ANA" }))));
    expect(removePlayer(s, "ana", 0)).toMatchObject({ players: [], hostId: null });
    const without = removePlayer(s, BOT_ID, 0);
    expect(without.players.map((p) => p.id)).toEqual(["ana"]);
    expect(must(joinLobby(without, { id: "bia", name: "BIA" })).players).toHaveLength(2);
  });

  it("no fim da rodada o robô está sempre pronto: o 'Próxima rodada' da pessoa já adianta", () => {
    let s = must(startGame(must(addBot(must(joinLobby(createLobby(), { id: "ana", name: "ANA" })))), mulberry32(4)));
    if (s.turnId === BOT_ID) s = must(answer(must(ask(s, BOT_ID, "É azul?")), "ana", "no"));
    s = must(guess(s, "ana", wrongFor(s, "ana"), 0));
    expect(s.phase).toBe("round_end");
    expect(must(markReady(s, "ana", mulberry32(1))).phase).toBe("playing");
  });
});

describe("rodada", () => {
  it("30 personagens diferentes do baralho, dois segredos diferentes no tabuleiro", () => {
    for (const deck of DECK_IDS) {
      for (let seed = 1; seed <= 40; seed++) {
        const s = started(seed, 3, deck);
        const board = s.round!.board;
        expect(board).toHaveLength(BOARD_SIZE);
        expect(new Set(board).size).toBe(BOARD_SIZE);
        const pool = new Set(deckPool(deck));
        expect(board.every((id) => pool.has(id))).toBe(true);
        const [a, b] = [secretOf(s, "ana"), secretOf(s, "bia")];
        expect(a).not.toBe(b);
        expect(board).toContain(a);
        expect(board).toContain(b);
      }
    }
  });

  it("o sorteio usa o baralho inteiro (não sempre os mesmos 30)", () => {
    const seen = new Set<string>();
    // 200 boards of 30 out of 1025: about 1022 different ones are expected if the draw is uniform.
    for (let seed = 1; seed <= 200; seed++) for (const id of started(seed).round!.board) seen.add(id);
    expect(seen.size).toBeGreaterThan(1000);
  });

  it("sample não repete e respeita o tamanho do pool", () => {
    const rng = mulberry32(3);
    expect(sample([1, 2, 3], 5, rng).sort()).toEqual([1, 2, 3]);
    const s = sample([...Array(100).keys()], 30, rng);
    expect(new Set(s).size).toBe(30);
  });

  it("pergunta → resposta → a vez passa pra quem respondeu", () => {
    let s = started();
    const a = s.turnId!;
    const b = otherOf(s, a);
    expect(ask(s, b, "É azul?")).toEqual({ ok: false, error: "not_your_turn" });
    s = must(ask(s, a, "  É   do tipo\nfogo?  "));
    expect(s.round!.questions).toEqual([{ by: a, text: "É do tipo fogo?", answer: null }]);
    expect(s).toMatchObject({ turnId: b, step: "answer" });
    expect(ask(s, a, "Outra?")).toEqual({ ok: false, error: "not_your_turn" });
    expect(guess(s, a, s.round!.board[0], 0)).toEqual({ ok: false, error: "not_your_turn" });
    expect(answer(s, a, "yes")).toEqual({ ok: false, error: "not_your_turn" });
    expect(answer(s, b, "talvez")).toEqual({ ok: false, error: "bad_answer" });
    s = must(answer(s, b, "no"));
    expect(s.round!.questions[0].answer).toBe("no");
    expect(s).toMatchObject({ turnId: b, step: "ask" });
    expect(s.events).toEqual([{ t: "answer", p: b, asker: a, answer: "no", text: "É do tipo fogo?" }]);
    expect(s.stats[a].questions).toBe(1);
  });

  it("pergunta por voz: qualquer um dos dois passa a vez de quem pergunta; o segundo toque não passa de novo", () => {
    let s = started();
    const a = s.turnId!;
    const b = otherOf(s, a);
    // the one who answered taps "Respondi, minha vez"
    s = must(passAloud(s, b, 0));
    expect(s.round!.questions).toEqual([{ by: a, text: "", answer: "aloud" }]);
    expect(s).toMatchObject({ turnId: b, step: "ask" });
    expect(s.events).toEqual([{ t: "aloud", p: a, by: b }]);
    expect(s.stats[a].questions).toBe(1);
    // the asker taps "Perguntei por voz" at the same time: their screen still showed 0 questions, nothing changes
    expect(passAloud(s, a, 0)).toEqual({ ok: true, state: s });
    // now b asks aloud and taps it themself
    s = must(passAloud(s, b, 1));
    expect(s.round!.questions[1]).toEqual({ by: b, text: "", answer: "aloud" });
    expect(s).toMatchObject({ turnId: a, step: "ask" });
    expect(s.events).toEqual([{ t: "aloud", p: b, by: b }]);
    // typed and aloud questions mix: a types one, and while it waits for the answer nobody can pass it aloud
    s = must(ask(s, a, "É lendário?"));
    expect(passAloud(s, b, 3)).toEqual({ ok: false, error: "not_your_turn" });
    expect(passAloud(s, a, 3)).toEqual({ ok: false, error: "not_your_turn" });
    s = must(answer(s, b, "yes"));
    expect(s.round!.questions.map((q) => q.answer)).toEqual(["aloud", "aloud", "yes"]);
  });

  it("pergunta por voz: só jogadores, só com a rodada em andamento, contagem válida", () => {
    const s = started();
    const a = s.turnId!;
    expect(passAloud(s, "zed", 0)).toEqual({ ok: false, error: "not_a_player" });
    for (const bad of [-1, 1, 0.5, "0", null]) expect(passAloud(s, a, bad)).toEqual({ ok: false, error: "no_question" });
    expect(passAloud(lobby(), "ana", 0)).toEqual({ ok: false, error: "not_playing" });
    const over = must(guess(s, a, secretOf(s, otherOf(s, a)), 0));
    expect(passAloud(over, a, 0)).toEqual({ ok: false, error: "not_playing" });
  });

  it("pergunta curta, longa ou que não é texto é recusada", () => {
    const s = started();
    const a = s.turnId!;
    expect(ask(s, a, "oi")).toEqual({ ok: false, error: "bad_question" });
    expect(ask(s, a, "x".repeat(MAX_QUESTION_CHARS + 1))).toEqual({ ok: false, error: "bad_question" });
    expect(ask(s, a, 42)).toEqual({ ok: false, error: "bad_question" });
    expect(ask(s, a, "\u0000\u0001  ")).toEqual({ ok: false, error: "bad_question" });
  });

  it("chute certo: leva a rodada; chute errado: a rodada vai pro outro", () => {
    let s = started();
    const a = s.turnId!;
    const b = otherOf(s, a);
    const right = must(guess(s, a, secretOf(s, b), 1000));
    expect(right).toMatchObject({ phase: "round_end", turnId: null, step: null, nextAt: 1000 + TIMING.ROUND_END_MS });
    expect(right.round!.winnerId).toBe(a);
    expect(right.players.find((p) => p.id === a)!.wins).toBe(1);
    expect(right.stats[a]).toMatchObject({ rightGuesses: 1, roundsWon: 1 });

    const wrong = must(guess(s, a, wrongFor(s, a), 1000));
    expect(wrong.round!.winnerId).toBe(b);
    expect(wrong.players.find((p) => p.id === b)!.wins).toBe(1);
    expect(wrong.stats[a].wrongGuesses).toBe(1);
    expect(wrong.events.map((e) => e.t)).toEqual(["guess", "round_won"]);

    expect(guess(s, a, "p999999", 0)).toEqual({ ok: false, error: "not_on_board" });
    s = must(ask(s, a, "É lendário?"));
    expect(guess(s, b, secretOf(s, a), 0)).toEqual({ ok: false, error: "not_your_turn" });
  });

  it("virar cartas: só no próprio tabuleiro, só cartas do tabuleiro, a qualquer hora da rodada", () => {
    let s = started();
    const a = s.turnId!;
    const b = otherOf(s, a);
    const [c1, c2] = s.round!.board;
    s = must(flip(s, b, c1, true)); // even when it is not b's turn
    s = must(flip(s, b, c2, true));
    expect(s.round!.down[b]).toEqual([c1, c2]);
    expect(s.round!.down[a]).toEqual([]);
    expect(must(flip(s, b, c1, true))).toBe(s); // already down: nothing changes
    s = must(flip(s, b, c1, false));
    expect(s.round!.down[b]).toEqual([c2]);
    expect(flip(s, b, "p999999", true)).toEqual({ ok: false, error: "not_on_board" });
    expect(flip(s, "caio", c1, true)).toEqual({ ok: false, error: "not_a_player" });
    expect(flip(s, b, c1, "sim")).toEqual({ ok: false, error: "bad_flip" });
    s = must(resetFlips(s, b));
    expect(s.round!.down[b]).toEqual([]);
  });

  it("a próxima rodada alterna quem começa e sorteia outro tabuleiro; acaba com N vitórias", () => {
    const rng = mulberry32(11);
    let s = started(11, 3);
    const first = s.turnId!;
    s = must(guess(s, first, secretOf(s, otherOf(s, first)), 0));
    const board1 = s.round!.board;
    s = must(advanceRound(s, rng));
    expect(s.phase).toBe("playing");
    expect(s.roundNo).toBe(2);
    expect(s.turnId).toBe(otherOf(s, first));
    expect(s.round!.board).not.toEqual(board1);
    expect(s.round!.down).toEqual({ ana: [], bia: [] });
    // first wins again: 2 of 3, end of the match
    const second = s.turnId!;
    s = must(guess(s, second, wrongFor(s, second), 0)); // second misses: first takes it
    s = must(advanceRound(s, rng));
    expect(s.phase).toBe("game_over");
    expect(s.winnerId).toBe(first);
    expect(s.standings!.map((x) => [x.playerId, x.wins])).toEqual([
      [first, 2],
      [second, 0],
    ]);
  });

  it("'Próxima rodada': avança na hora quando todos os conectados apertam", () => {
    const rng = mulberry32(2);
    let s = started(2);
    s = must(guess(s, s.turnId!, s.round!.board[0], 0));
    s = must(markReady(s, "ana", rng));
    expect(s).toMatchObject({ phase: "round_end", ready: ["ana"] });
    s = must(markReady(s, "bia", rng));
    expect(s.phase).toBe("playing");
    // with bia gone, ana alone is enough
    let t = started(2);
    t = must(guess(t, t.turnId!, t.round!.board[0], 0));
    t = setPlayerConnected(t, "bia", false, 0);
    expect(must(markReady(t, "ana", rng)).phase).toBe("playing");
  });
});

describe("W.O.", () => {
  it("só depois de 1 minuto com o outro fora, e só por quem ficou", () => {
    let s = started();
    s = setPlayerConnected(s, "bia", false, 10_000);
    expect(canClaimWalkover(s, "ana", 10_000 + TIMING.WALKOVER_MS - 1)).toBe(false);
    expect(claimWalkover(s, "ana", 10_000)).toEqual({ ok: false, error: "cannot_claim" });
    expect(canClaimWalkover(s, "bia", 10_000 + TIMING.WALKOVER_MS)).toBe(false);
    const over = must(claimWalkover(s, "ana", 10_000 + TIMING.WALKOVER_MS));
    expect(over).toMatchObject({ phase: "game_over", winnerId: "ana", walkover: true });
    expect(over.events).toEqual([{ t: "walkover", p: "ana" }]);
  });

  it("a sala vazia que volta dá uma janela nova (ninguém ganha por W.O. só porque o servidor ficou parado)", () => {
    let s = started();
    s = { ...s, players: s.players.map((p) => ({ ...p, connected: p.id === "ana", awaySince: p.id === "ana" ? null : 0 })) };
    expect(canClaimWalkover(s, "ana", 10 * TIMING.WALKOVER_MS)).toBe(true);
    s = refreshClocks(s, 10 * TIMING.WALKOVER_MS);
    expect(canClaimWalkover(s, "ana", 10 * TIMING.WALKOVER_MS)).toBe(false);
  });

  it("sair no meio da partida só marca como fora; no lobby tira da sala", () => {
    const s = started();
    expect(removePlayer(s, "bia", 5).players.find((p) => p.id === "bia")).toMatchObject({ connected: false, awaySince: 5 });
    expect(removePlayer(lobby(), "bia", 5).players.map((p) => p.id)).toEqual(["ana"]);
  });

  it("revanche volta pro lobby mantendo o baralho e o melhor de N", () => {
    let s = started(3, 5, "anime");
    s = must(claimWalkover(setPlayerConnected(s, "bia", false, 0), "ana", TIMING.WALKOVER_MS));
    const back = returnToLobby(s);
    expect(back).toMatchObject({ phase: "lobby", deck: "anime", bestOf: 5, round: null, winnerId: null });
    expect(back.players.map((p) => p.id)).toEqual(["ana"]);
  });
});

describe("segredo (toView)", () => {
  it("cada um vê só o próprio personagem e as próprias cartas viradas; o outro vê só quantas estão de pé", () => {
    let s = started();
    const secrets = [secretOf(s, "ana"), secretOf(s, "bia")];
    const [c1, c2, c3] = s.round!.board.filter((c) => !secrets.includes(c));
    s = must(flip(s, "ana", c1, true));
    s = must(flip(s, "ana", c2, true));
    s = must(flip(s, "bia", c3, true));
    const ana = toView(s, "ana");
    const bia = toView(s, "bia");
    const spec = toView(s, "zed");
    const nobody = toView(s, null);
    expect(ana.mySecret).toBe(secretOf(s, "ana"));
    expect(bia.mySecret).toBe(secretOf(s, "bia"));
    expect(ana.myDown).toEqual([c1, c2]);
    expect(bia.myDown).toEqual([c3]);
    for (const v of [spec, nobody]) {
      expect(v.mySecret).toBeNull();
      expect(v.myDown).toEqual([]);
    }
    for (const v of [ana, bia, spec, nobody]) {
      expect(v.secrets).toBeNull();
      expect(v.players.map((p) => p.standing)).toEqual([BOARD_SIZE - 2, BOARD_SIZE - 1]);
    }
    // Outside the board (where it is one of 30), the other's secret appears nowhere in the message.
    const outsideBoard = (v: typeof ana) => JSON.stringify({ ...v, board: [] });
    expect(outsideBoard(ana)).not.toContain(`"${secretOf(s, "bia")}"`);
    expect(outsideBoard(bia)).not.toContain(`"${secretOf(s, "ana")}"`);
    for (const id of secrets) expect(outsideBoard(spec)).not.toContain(`"${id}"`);
  });

  it("os dois personagens aparecem pra todo mundo quando a rodada acaba", () => {
    let s = started();
    s = must(guess(s, s.turnId!, s.round!.board[0], 0));
    for (const who of ["ana", "bia", null]) expect(toView(s, who).secrets).toEqual(s.round!.secrets);
  });
});

describe("cantos das regras", () => {
  it("no meio da partida ninguém novo entra; quem já jogava volta conectado", () => {
    let s = started();
    expect(joinLobby(s, { id: "zed", name: "ZED" })).toEqual({ ok: false, error: "game_in_progress" });
    s = setPlayerConnected(s, "bia", false, 500);
    expect(s.players.find((p) => p.id === "bia")).toMatchObject({ connected: false, awaySince: 500 });
    // nothing changed: the very same object comes back (the controller then does not send the state again)
    expect(setPlayerConnected(s, "bia", false, 900)).toBe(s);
    expect(setPlayerConnected(s, "zed", true, 900)).toBe(s);
    s = must(joinLobby(s, { id: "bia", name: "BIA 2", avatarUrl: "x.png" }));
    expect(s.players.find((p) => p.id === "bia")).toMatchObject({ connected: true, awaySince: null, name: "BIA 2", avatarUrl: "x.png" });
  });

  it("fora da rodada nenhum lance vale, e as escolhas da sala só mudam no lobby", () => {
    const l = lobby();
    for (const r of [ask(l, "ana", "É azul?"), answer(l, "ana", "yes"), guess(l, "ana", "p1", 0), flip(l, "ana", "p1", true), resetFlips(l, "ana"), passAloud(l, "ana", 0)]) {
      expect(r).toEqual({ ok: false, error: "not_playing" });
    }
    const s = started();
    expect(setDeck(s, "anime")).toEqual({ ok: false, error: "not_in_lobby" });
    expect(setBestOf(s, 5)).toEqual({ ok: false, error: "not_in_lobby" });
    expect(advanceRound(s, mulberry32(1))).toEqual({ ok: false, error: "not_round_end" });
    expect(markReady(s, "ana", mulberry32(1))).toEqual({ ok: false, error: "not_round_end" });
  });

  it("responder sem pergunta esperando é recusado", () => {
    const s = started();
    const a = s.turnId!;
    const b = otherOf(s, a);
    expect(answer({ ...s, turnId: b, step: "answer" }, b, "yes")).toEqual({ ok: false, error: "no_question" });
  });

  it("virar e desvirar: só quem joga, só verdadeiro ou falso; 'Desvirar todas' sem nada virado não muda nada", () => {
    let s = started();
    const card = s.round!.board[3];
    expect(flip(s, "zed", card, true)).toEqual({ ok: false, error: "not_a_player" });
    expect(flip(s, "ana", card, "sim")).toEqual({ ok: false, error: "bad_flip" });
    expect(resetFlips(s, "zed")).toEqual({ ok: false, error: "not_a_player" });
    expect(must(resetFlips(s, "ana"))).toBe(s);
    s = must(flip(must(flip(s, "ana", card, true)), "ana", s.round!.board[4], true));
    expect(must(flip(s, "ana", card, true))).toBe(s); // flipping it down again: nothing changes
    s = must(resetFlips(s, "ana"));
    expect(s.round!.down.ana).toEqual([]);
  });

  it("fim da rodada: só quem joga marca pronto, duas vezes não duplica; sozinho conectado, o próprio pronto já avança", () => {
    let s = started();
    const a = s.turnId!;
    s = must(guess(s, a, wrongFor(s, a), 0));
    expect(markReady(s, "zed", mulberry32(1))).toEqual({ ok: false, error: "not_a_player" });
    s = must(markReady(s, "ana", mulberry32(1)));
    expect(s.ready).toEqual(["ana"]);
    expect(must(markReady(s, "ana", mulberry32(1))).ready).toEqual(["ana"]);
    const alone = setPlayerConnected({ ...s, ready: [] }, "bia", false, 0);
    expect(must(markReady(alone, "ana", mulberry32(1))).phase).toBe("playing");
  });

  it("W.O. e relógios só existem com a partida rolando", () => {
    const l = lobby();
    expect(canClaimWalkover(l, "ana", 10 ** 9)).toBe(false);
    expect(refreshClocks(l, 5000)).toBe(l);
    let s = started();
    s = must(guess(s, s.turnId!, wrongFor(s, s.turnId!), 1000));
    s = setPlayerConnected(s, "bia", false, 1000);
    const back = refreshClocks(s, 90_000);
    expect(back.nextAt).toBe(90_000 + TIMING.ROUND_END_MS);
    expect(back.players.find((p) => p.id === "bia")!.awaySince).toBe(90_000);
    expect(back.players.find((p) => p.id === "ana")!.awaySince).toBeNull();
  });

  it("classificação final: quem venceu vem primeiro, mesmo sendo o segundo da sala", () => {
    let s = started(3, 1);
    // bia must win: if ana is on turn she misses (single guess), otherwise bia guesses right
    s = s.turnId === "ana" ? must(guess(s, "ana", wrongFor(s, "ana"), 0)) : must(guess(s, "bia", secretOf(s, "ana"), 0));
    s = must(advanceRound(s, mulberry32(1)));
    expect(s.phase).toBe("game_over");
    expect(s.standings!.map((x) => x.playerId)).toEqual(["bia", "ana"]);
    expect(s.standings![0]).toMatchObject({ wins: 1, roundsWon: 1 });
  });

  it("quem só assiste vê o tabuleiro e quantas cartas cada um tem de pé, nunca um segredo", () => {
    expect(toView(lobby(), null).players.map((p) => p.standing)).toEqual([0, 0]);
    let s = started();
    s = must(flip(s, "ana", s.round!.board[0], true));
    for (const viewer of [null, "zed"]) {
      const v = toView(s, viewer);
      expect(v.board).toHaveLength(BOARD_SIZE);
      expect(v).toMatchObject({ mySecret: null, myDown: [], secrets: null });
      expect(v.players.map((p) => p.standing)).toEqual([BOARD_SIZE - 1, BOARD_SIZE]);
    }
  });
});
