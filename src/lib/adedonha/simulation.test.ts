import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { CATALOG, HARD_LETTERS, checkAnswer } from "./categories";
import {
  AdedonhaState,
  ROUND_CHOICES,
  Result,
  advanceRound,
  beginWriting,
  callStop,
  createLobby,
  filledCount,
  finishReview,
  joinLobby,
  lockAnswers,
  scoreRound,
  setPlayerConnected,
  setReady,
  startGame,
  submitAnswers,
  timeUp,
  toView,
  toggleFlag,
} from "./engine";
import { must } from "./testKit";

// Whole random matches (2 to 10 people, 3 to 12 categories, 3 to 10 rounds): answers that are right,
// wrong, empty or repeated, flags, STOPs, timers, people dropping, checking the invariants every step.

function ensure(cond: boolean, msg: () => string) {
  if (!cond) throw new Error(msg());
}

type Rng = () => number;
const pick = <T,>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)];

/** A random answer: often right (from a small vocabulary, so repeats happen), sometimes wrong or empty. */
function randomAnswer(rng: Rng, letter: string): string {
  const roll = rng();
  if (roll < 0.15) return "";
  if (roll < 0.25) return pick(rng, ["Zebra", "Gato", "Azul", "Ovo"]);
  const tails = ["ala", "elo", "ico", "ão", "uca"];
  const lower = letter.toLowerCase();
  return pick(rng, [`${letter}${pick(rng, tails)}`, `${lower}${pick(rng, tails)}!`, `  ${letter}${pick(rng, tails)} `]);
}

function lobbyOf(n: number, rng: Rng): AdedonhaState {
  let s = createLobby();
  for (let i = 0; i < n; i++) s = must(joinLobby(s, { id: `p${i}`, name: `P${i}` })).state;
  const count = 3 + Math.floor(rng() * 10); // 3 to 12
  const selected = [...CATALOG].sort(() => rng() - 0.5).slice(0, count).map((c) => c.id);
  return {
    ...s,
    settings: { ...s.settings, selected, rounds: pick(rng, ROUND_CHOICES), seconds: pick(rng, [60, 90, 120, 180]), hardLetters: rng() < 0.3 },
  };
}

function checkInvariants(s: AdedonhaState, step: number) {
  const ids = s.players.map((p) => p.id);
  ensure(s.players.length >= 2 && s.players.length <= 10, () => `passo ${step}: ${s.players.length} jogadores`);
  ensure(new Set(s.usedLetters).size === s.usedLetters.length, () => `passo ${step}: letra repetida ${s.usedLetters}`);
  if (!s.settings.hardLetters) ensure(s.usedLetters.every((l) => !HARD_LETTERS.includes(l)), () => `passo ${step}: letra difícil sorteada`);
  ensure(s.usedLetters.length === s.roundNo, () => `passo ${step}: ${s.usedLetters.length} letras em ${s.roundNo} rodadas`);
  // total = sum of the rounds' points
  for (const p of s.players) {
    const sum = s.results.reduce((n, r) => n + (r.points[p.id] ?? 0), 0);
    ensure(p.score === sum, () => `passo ${step}: ${p.id} tem ${p.score}, as rodadas somam ${sum}`);
    ensure(p.score % 5 === 0, () => `passo ${step}: pontuação estranha ${p.score}`);
  }
  const r = s.round;
  if (!r) return;
  for (const id of ids) {
    for (const v of Object.values(r.answers[id] ?? {})) ensure(v.length > 0 && v.length <= 40 && v === v.trim(), () => `passo ${step}: resposta mal guardada "${v}"`);
  }
  if ((s.phase === "drawing" || s.phase === "writing" || s.phase === "stopping") && step % 3 === 0) {
    // nobody receives anybody else's answers (sampled every 3rd step: it renders a view per person)
    for (const viewer of [...ids, null]) {
      const v = toView(s, viewer);
      ensure(v.board === null, () => `passo ${step}: tabela vazou na fase ${s.phase}`);
      for (const other of ids) {
        if (other === viewer) continue;
        for (const ans of Object.values(r.answers[other] ?? {})) {
          if (ans.length < 4) continue;
          const mine = viewer ? Object.values(r.answers[viewer] ?? {}) : [];
          if (mine.includes(ans)) continue;
          ensure(!JSON.stringify(v).includes(JSON.stringify(ans)), () => `passo ${step}: a resposta "${ans}" de ${other} chegou em ${viewer}`);
        }
      }
      if (s.phase === "drawing") ensure(v.letter === null, () => `passo ${step}: letra vazou no sorteio`);
    }
  } else if (s.phase === "review" || s.phase === "results") {
    const table = scoreRound(r, ids, s.categories);
    for (const id of ids) {
      for (const c of s.categories) {
        const cell = table[id][c.id];
        ensure([0, 5, 10].includes(cell.points), () => `passo ${step}: célula com ${cell.points}`);
        if (cell.points > 0) ensure(checkAnswer(cell.answer, r.letter) === "ok" && !cell.annulled, () => `passo ${step}: inválida pontuou`);
        if (cell.points === 5) ensure(cell.repeated, () => `passo ${step}: 5 sem repetição`);
      }
    }
  }
}

function playOut(seed: number, n: number): { final: AdedonhaState; trace: string[] } {
  const rng = mulberry32(seed);
  let s = must(startGame(lobbyOf(n, rng), rng, 0)).state;
  const rounds = s.settings.rounds;
  const trace: string[] = [];
  let steps = 0;
  let now = 0;
  while (s.phase !== "game_over") {
    steps++;
    ensure(steps < 5000, () => `seed ${seed}: partida não terminou em 5000 passos`);
    now += 500;
    const ids = s.players.map((p) => p.id);
    let r: Result;
    switch (s.phase) {
      case "drawing":
        r = beginWriting(s, now);
        break;
      case "writing":
      case "stopping": {
        const roll = rng();
        const who = pick(rng, ids);
        if (roll < 0.55) {
          // someone types: a few fields at once
          const answers: Record<string, string> = {};
          for (const c of s.categories) if (rng() < 0.5) answers[c.id] = randomAnswer(rng, s.round!.letter);
          r = submitAnswers(s, who, s.roundNo, answers);
        } else if (s.phase === "writing" && roll < 0.75) {
          const full = filledCount(s.round!.answers[who], s.categories) === s.categories.length;
          r = callStop(s, who, s.roundNo, now);
          ensure(r.ok === full, () => `seed ${seed}: STOP de ${who} com tudo preenchido=${full} deu ${JSON.stringify(r)}`);
          if (!r.ok) continue;
        } else if (roll < 0.8) {
          s = setPlayerConnected(s, who, !s.players.find((p) => p.id === who)!.connected);
          continue;
        } else r = s.phase === "writing" ? timeUp(s, now) : lockAnswers(s, now);
        break;
      }
      case "review": {
        const roll = rng();
        if (roll < 0.6) {
          const author = pick(rng, ids);
          const flagger = pick(rng, ids);
          const c = pick(rng, s.categories);
          const flaggable = author !== flagger && checkAnswer(s.round!.answers[author]?.[c.id], s.round!.letter) === "ok";
          r = toggleFlag(s, flagger, s.roundNo, author, c.id, rng() < 0.8);
          ensure(r.ok === flaggable, () => `seed ${seed}: flag ${flagger}→${author}/${c.id} deu ${JSON.stringify(r)}`);
          if (!r.ok) continue;
        } else if (roll < 0.9) r = setReady(s, pick(rng, ids), s.roundNo, rng() < 0.85);
        else r = finishReview(s, now);
        break;
      }
      case "results":
        r = advanceRound(s, rng, now);
        break;
      default:
        throw new Error(`fase inesperada ${s.phase}`);
    }
    ensure(r.ok, () => `seed ${seed}: ação recusada na fase ${s.phase} → ${JSON.stringify(r)}`);
    if (r.ok) s = r.state;
    trace.push(`${s.phase}:${s.roundNo}:${s.eventSeq}`);
    checkInvariants(s, steps);
  }
  ensure(s.roundNo === rounds, () => `seed ${seed}: acabou na rodada ${s.roundNo} de ${rounds}`);
  return { final: s, trace };
}

describe("partidas inteiras ao acaso", () => {
  it("120 partidas (2 a 10 pessoas): sempre acabam depois de N rodadas, letras sem repetir, total = soma das rodadas, segredo até a conferência", () => {
    for (let seed = 1; seed <= 120; seed++) {
      const n = 2 + (seed % 9);
      const { final } = playOut(seed, n);
      ensure(final.phase === "game_over", () => `seed ${seed}: não acabou`);
      ensure(final.results.length === final.settings.rounds, () => `seed ${seed}: ${final.results.length} resultados`);
      ensure(final.standings!.length === n, () => `seed ${seed}: classificação com ${final.standings!.length}`);
      ensure(final.standings![0].playerId === final.winnerId, () => `seed ${seed}: vencedor ≠ 1º`);
      ensure(
        final.standings!.every((st, i, a) => i === 0 || (a[i - 1].score >= st.score && (a[i - 1].score === st.score ? a[i - 1].rank === st.rank : st.rank === i + 1))),
        () => `seed ${seed}: classificação fora de ordem ${JSON.stringify(final.standings)}`
      );
      for (const st of final.standings!) {
        ensure(st.score === st.tens * 10 + st.fives * 5, () => `seed ${seed}: ${st.name} ${st.score} ≠ ${st.tens}×10 + ${st.fives}×5`);
      }
    }
    expect(true).toBe(true);
  });

  it("mesma semente = mesma partida", () => {
    for (const seed of [3, 42, 99]) {
      const a = playOut(seed, 2 + (seed % 9));
      const b = playOut(seed, 2 + (seed % 9));
      expect(b.trace).toEqual(a.trace);
      expect(b.final.usedLetters).toEqual(a.final.usedLetters);
      expect(b.final.standings).toEqual(a.final.standings);
    }
  });
});
