import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { WORDS, letterSlots } from "./catalog";
import {
  DRAWER_POINTS, LEVEL_BONUS, MAX_GUESSES_KEPT, MAX_GUESS_CHARS, MAX_PLAYERS, ORDER_POINTS, RabiscoState, Result,
  advanceTurn, autoPick, closeTurn, createLobby, drawCard, everybodyGotIt, giveUp, hintsFor, joinLobby, openLetter, pickWord, refreshClock, removePlayer,
  returnToLobby, setPlayerConnected, setRounds, setSeconds, skipTurn, startGame, submitGuess, timeUp, toView,
} from "./engine";
import { TIMING } from "./timing";

const rng = () => mulberry32(7);
const good = (r: Result): RabiscoState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const bad = (r: Result) => (r.ok ? "ok" : r.error);
const lobby = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`).reduce((s, id) => good(joinLobby(s, { id, name: id.toUpperCase() })), createLobby());

/** p1 draws the word of this level; the others guess. */
function drawing(n = 4, level: 0 | 1 | 2 = 0, rounds = 1): RabiscoState {
  const s = good(startGame(good(setRounds(lobby(n), rounds)), rng(), 0));
  return good(pickWord(s, "p1", s.turn!.card[level], 1000));
}
const wordIn = (s: RabiscoState) => WORDS[s.turn!.wordId!];
let t = 2000;
const guess = (s: RabiscoState, id: string, text = wordIn(s).text) => submitGuess(s, id, text, (t += 1000));
const score = (s: RabiscoState, id: string) => s.players.find((p) => p.id === id)!.score;

describe("a sala", () => {
  it("até 10 pessoas, o primeiro é o host e ele passa adiante quando sai", () => {
    const full = lobby(MAX_PLAYERS);
    expect(bad(joinLobby(full, { id: "x", name: "X" }))).toBe("room_full");
    expect(full.hostId).toBe("p1");
    expect(removePlayer(full, "p1").hostId).toBe("p2");
    expect(good(joinLobby(full, { id: "p3", name: "Novo" })).players[2].name).toBe("Novo");
  });
  it("voltas e tempo só da lista e só na sala", () => {
    expect(good(setSeconds(good(setRounds(lobby(2), 4)), 120))).toMatchObject({ rounds: 4, seconds: 120 });
    expect([bad(setRounds(lobby(2), 9)), bad(setSeconds(lobby(2), 5)), bad(setRounds(drawing(), 2))]).toEqual(["bad_rounds", "bad_seconds", "not_in_lobby"]);
    expect(bad(startGame(lobby(1), rng(), 0))).toBe("not_enough_players");
    expect(bad(joinLobby(drawing(), { id: "x", name: "X" }))).toBe("game_in_progress");
  });
});

describe("a carta", () => {
  it("uma palavra de cada nível, sem repetir até acabar", () => {
    const r = rng();
    let used: number[] = [];
    const seen = new Set<number>();
    for (let i = 0; i < 80; i++) {
      const d = drawCard(used, r);
      expect(d.card.map((id) => WORDS[id].level)).toEqual(["easy", "medium", "hard"]);
      for (const id of d.card) {
        expect(seen.has(id)).toBe(false);
        seen.add(id);
      }
      used = d.used;
    }
    // When a level is over it comes back, and only that one.
    for (let i = 0; i < 200; i++) used = drawCard(used, r).used;
  });
  it("só quem desenha escolhe, e só uma das três", () => {
    const s = good(startGame(lobby(3), rng(), 0));
    const other = WORDS.find((w) => !s.turn!.card.includes(w.id))!.id;
    expect([bad(pickWord(s, "p2", s.turn!.card[0], 0)), bad(pickWord(s, "p1", other, 0)), bad(pickWord(drawing(), "p1", 0, 0))]).toEqual(["not_drawer", "bad_word", "not_picking"]);
    const auto = good(autoPick(s, 500));
    expect([auto.phase, auto.turn!.wordId, auto.deadline]).toEqual(["drawing", s.turn!.card[0], 500 + s.seconds * 1000]);
    expect(auto.events[0]).toMatchObject({ t: "picked", auto: true });
  });
});

describe("as dicas", () => {
  it("palavra curta não ganha letra, e nunca se entrega mais de um terço", () => {
    expect([1, 3, 4, 7, 10, 30].map(hintsFor)).toEqual([0, 0, 1, 2, 3, 3]);
    for (let n = 1; n < 40; n++) expect(hintsFor(n)).toBeLessThanOrEqual(n / 3);
  });
  it("abrem letras diferentes, nos tempos certos, só pra quem está chutando", () => {
    let s = drawing(3, 2);
    const want = hintsFor(letterSlots(wordIn(s).text).length);
    expect(s.turn!.hintsAt).toEqual(TIMING.HINTS_AT.slice(0, want).map((f) => 1000 + Math.round(s.seconds * 1000 * f)));
    const r = rng();
    for (let i = 0; i < want; i++) s = good(openLetter(s, r));
    expect(new Set(s.turn!.open).size).toBe(want);
    expect(bad(openLetter(s, r))).toBe("no_hint");
    const shown = toView(s, "p2").pattern.filter((ch) => ch !== null && /[\p{L}\p{N}]/u.test(ch));
    expect(shown).toHaveLength(want);
    expect(toView(s, "p1").pattern.join("")).toBe(wordIn(s).text);
  });
});

describe("chutar", () => {
  it("quem acerta antes ganha mais, e quem desenha ganha pelo tanto de gente que acertou", () => {
    let s = drawing(4, 1);
    const bonus = LEVEL_BONUS.medium;
    s = good(guess(s, "p3"));
    s = good(guess(s, "p2"));
    expect([score(s, "p3"), score(s, "p2"), score(s, "p1")]).toEqual([ORDER_POINTS[0] + bonus, ORDER_POINTS[1] + bonus, 0]);
    expect(s.phase).toBe("drawing");
    s = good(guess(s, "p4"));
    expect([s.phase, s.turn!.reason, score(s, "p1")]).toEqual(["turn_end", "all", DRAWER_POINTS + bonus]);
    expect(s.events.map((e) => e.t)).toEqual(["solved", "end"]);
  });
  it("o primeiro acerto apressa os outros, sem nunca dar mais tempo", () => {
    const s = drawing(4);
    const first = good(submitGuess(s, "p2", wordIn(s).text, 5000));
    expect(first.deadline).toBe(5000 + TIMING.RUSH_MS);
    const late = s.deadline - 1000;
    expect(good(submitGuess(s, "p2", wordIn(s).text, late)).deadline).toBe(s.deadline);
  });
  it("recusas: quem desenha, quem já acertou, vazio, comprido, rápido demais e repetido", () => {
    let s = drawing(4);
    const word = wordIn(s).text;
    expect(bad(submitGuess(s, "p1", word, 5000))).toBe("drawer_cannot_guess");
    expect(bad(submitGuess(s, "eva", word, 5000))).toBe("not_in_room");
    expect(bad(submitGuess(s, "p2", " !? ", 5000))).toBe("bad_guess");
    expect(bad(submitGuess(s, "p2", "a".repeat(MAX_GUESS_CHARS + 1), 5000))).toBe("bad_guess");
    s = good(submitGuess(s, "p2", "nada a ver", 5000));
    expect(bad(submitGuess(s, "p2", word, 5100))).toBe("too_fast");
    expect(bad(submitGuess(s, "p2", "NADA  A VER", 9000))).toBe("already_guessed");
    expect(submitGuess(s, "p3", "nada a ver", 5100).ok).toBe(true);
    s = good(submitGuess(s, "p2", word, 9000));
    expect(bad(submitGuess(s, "p2", word, 10_000))).toBe("already_solved");
  });
  it("guarda só os últimos chutes", () => {
    let s = drawing(3);
    for (let i = 0; i < MAX_GUESSES_KEPT + 5; i++) s = good(guess(s, "p2", `chute numero ${i}`));
    expect(s.turn!.guesses).toHaveLength(MAX_GUESSES_KEPT);
    expect(s.turn!.guesses[0].n).toBe(6);
  });
});

describe("o fim de cada desenho", () => {
  it("tempo esgotado sem acerto: ninguém pontua", () => {
    const s = good(timeUp(drawing(3)));
    expect([s.phase, s.turn!.reason, s.players.map((p) => p.score)]).toEqual(["turn_end", "time", [0, 0, 0]]);
  });
  it("com parte da mesa acertando, quem desenha ganha a parte dele", () => {
    const s = good(timeUp(good(guess(drawing(5), "p2"))));
    expect(s.turn!.drawerPoints).toBe(Math.round(DRAWER_POINTS / 4));
  });
  it("quem saiu não conta, e se só faltava ele o desenho termina", () => {
    let s = good(guess(drawing(3), "p2"));
    expect([everybodyGotIt(s), bad(closeTurn(s))]).toEqual([false, "not_drawing"]);
    s = setPlayerConnected(s, "p3", false);
    s = good(closeTurn(s));
    expect([s.phase, s.turn!.drawerPoints]).toEqual(["turn_end", DRAWER_POINTS]);
  });
  it("desistir é só de quem desenha; pular vale antes ou depois de escolher", () => {
    expect(bad(giveUp(drawing(), "p2"))).toBe("not_drawer");
    expect(good(giveUp(drawing(), "p1")).turn!.reason).toBe("gave_up");
    const skipped = good(skipTurn(good(startGame(lobby(2), rng(), 0))));
    expect([skipped.turn!.status, skipped.events[0]]).toEqual(["skipped", { t: "end", reason: "away", drawer: "p1", word: null, solved: 0, drawerPoints: 0 }]);
  });
  it("cada um desenha o número de voltas combinado, na ordem, e no fim ganha quem tem mais pontos", () => {
    let s = drawing(3, 0, 2);
    const order = [s.turn!.drawerId];
    const r = rng();
    s = good(guess(s, "p2"));
    for (;;) {
      s = good(timeUp(s));
      s = good(advanceTurn(s, r, 0));
      if (s.phase === "game_over") break;
      order.push(s.turn!.drawerId);
      s = good(autoPick(s, 0));
    }
    expect(order).toEqual(["p1", "p2", "p3", "p1", "p2", "p3"]);
    expect([s.winnerId, s.standings![0].score >= s.standings![1].score]).toEqual(["p2", true]);
    expect(s.standings!.map((x) => x.drawn)).toEqual([2, 2, 2]);
    const back = returnToLobby(setPlayerConnected(s, "p1", false));
    expect([back.phase, back.players.map((p) => p.id), back.hostId, back.players[0].score, back.used.length]).toEqual(["lobby", ["p2", "p3"], "p2", 0, s.used.length]);
  });
});

describe("o que cada um vê", () => {
  it("quem chuta vê só o formato; o quase é só de quem chutou", () => {
    let s = drawing(3);
    const word = wordIn(s).text;
    const near = word.slice(0, -1) + (word.endsWith("x") ? "zz" : "xx");
    s = good(guess(s, "p2", near));
    const result = s.turn!.guesses[0].result;
    if (result === "close") {
      expect(toView(s, "p2").guesses[0].result).toBe("close");
      expect(toView(s, "p3").guesses[0].result).toBe("wrong");
      expect(JSON.stringify(toView(s, "p3").events)).not.toContain("close");
    }
    s = good(guess(s, "p2"));
    expect(toView(s, "p3").guesses[1]).toEqual({ n: 2, by: "p2", text: null, result: "right" });
    expect(toView(s, "p2").guesses[1].text).toBe(word);
    expect(toView(s, null)).toMatchObject({ word: null, card: null });
    expect(toView(s, "p1").word!.text).toBe(word);
    expect(toView(good(timeUp(s)), null).word!.text).toBe(word);
  });
  it("sala vazia por um tempo: quem volta ganha o relógio de novo, sem repetir dicas", () => {
    let s = drawing(3, 2);
    s = good(openLetter(s, rng()));
    const back = refreshClock(s, 1_000_000);
    expect(back.deadline).toBe(1_000_000 + s.seconds * 1000);
    expect(back.turn!.hintsAt).toHaveLength(s.turn!.hintsAt.length);
    expect(refreshClock(lobby(2), 5)).toEqual(lobby(2));
  });
});
