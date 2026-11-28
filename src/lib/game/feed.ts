// What becomes a line in the Fodinha history (and a sound) from the changes between
// two table states: new round, vira and manilha, bets, cards played,
// who took the trick, who hit/missed the bet and how many points they took.

import type { FeedInput } from "@/lib/feed";
import { Card, getManilhaValue } from "./rules";
import type { GameState } from "./state-machine";

export interface FeedCtx {
  /** Name of whoever is looking (becomes "Você"). */
  me: string;
}

/** Sounds that accompany the changes (the screen decides how to play them). */
export type FodinhaCue = "deal" | "bet" | "play" | "trick" | "trickMine" | "hit" | "miss" | "over";

export interface FodinhaDiff {
  /** New match (or not even started yet): the list starts from zero. */
  reset: boolean;
  items: FeedInput[];
  cues: FodinhaCue[];
  /** Filled in the moment the round ends: who hit the bet. */
  roundResults: { name: string; hit: boolean }[] | null;
}

const SUIT_SYMBOL = { hearts: "♥", spades: "♠", diamonds: "♦", clubs: "♣" } as const;
export const fmtCard = (c: Card) => `${c.value}${SUIT_SYMBOL[c.suit]}`;

const cardKey = (c: Card) => `${c.suit}-${c.value}`;
const pts = (n: number) => `${n} ${n === 1 ? "ponto" : "pontos"}`;

export function diffFodinha(prev: GameState | null, next: GameState, ctx: FeedCtx): FodinhaDiff {
  const none: FodinhaDiff = { reset: false, items: [], cues: [], roundResults: null };
  // Table still empty: nothing to record.
  if (next.phase === "waiting") return { ...none, reset: true };
  // First screen (opened or reloaded): only says which round we are in, if they are still shuffling; the rest is not made up.
  if (!prev) {
    const n = next.currentRoundCards;
    const dealer = next.players[next.dealerIndex]?.name;
    return next.phase === "shuffling" && dealer
      ? { ...none, reset: true, items: [{ text: `🃏 Rodada de ${n} ${n === 1 ? "carta" : "cartas"}: ${dealer === ctx.me ? "você dá" : `${dealer} dá`} as cartas`, tone: "special" }] }
      : { ...none, reset: true };
  }

  const who = (name: string) => (name === ctx.me ? "Você" : name);
  const items: FeedInput[] = [];
  const cues: FodinhaCue[] = [];
  let roundResults: FodinhaDiff["roundResults"] = null;

  // New match: back to 1 card, or left the game-over screen.
  const newGame = (prev.phase === "game_over" && next.phase !== "game_over") || next.currentRoundCards < prev.currentRoundCards;
  const sameRound = !newGame && next.currentRoundCards === prev.currentRoundCards;

  // ── new round: who deals the cards
  if (next.phase === "shuffling" && (newGame || prev.phase !== "shuffling" || !sameRound)) {
    const n = next.currentRoundCards;
    const dealer = next.players[next.dealerIndex]?.name ?? "Alguém";
    items.push({
      text: `🃏 Rodada de ${n} ${n === 1 ? "carta" : "cartas"}: ${dealer === ctx.me ? "você dá" : `${dealer} dá`} as cartas`,
      tone: "special",
    });
  }

  // ── cards dealt: vira and manilha
  if (prev.phase === "shuffling" && next.phase === "betting" && next.vira) {
    items.push({ text: `🂠 Vira ${fmtCard(next.vira)}, a manilha é o ${getManilhaValue(next.vira)}`, tone: "special" });
    cues.push("deal");
  }

  // ── bets
  if (sameRound && prev.phase === "betting") {
    for (const p of next.players) {
      const before = prev.players.find((x) => x.id === p.id);
      if (before && before.bet === null && p.bet !== null) {
        items.push({ text: `💭 ${who(p.name)} apostou ${p.bet}`, tone: "info" });
        if (!cues.includes("bet")) cues.push("bet");
      }
    }
  }

  // ── cards played and trick won
  if (sameRound && prev.phase === "playing") {
    for (const p of next.players) {
      const before = prev.players.find((x) => x.id === p.id);
      if (!before) continue;
      const still = new Set(p.cards.map(cardKey));
      for (const c of before.cards.filter((c) => !still.has(cardKey(c)))) {
        items.push({ text: `🎴 ${who(p.name)} jogou ${fmtCard(c)}`, tone: "info" });
        if (!cues.includes("play")) cues.push("play");
      }
    }
    for (const p of next.players) {
      const before = prev.players.find((x) => x.id === p.id);
      if (before && p.tricks > before.tricks) {
        items.push({ text: `🏆 ${who(p.name)} levou a vaza`, tone: p.name === ctx.me ? "good" : "info" });
        cues.push(p.name === ctx.me ? "trickMine" : "trick");
      }
    }
  }

  // ── end of the round: hit or missed the bet
  if (next.phase === "round_end" && prev.phase !== "round_end") {
    roundResults = next.players.map((p) => ({ name: p.name, hit: p.bet === p.tricks }));
    const hits = roundResults.filter((r) => r.hit).map((r) => who(r.name));
    if (hits.length > 0) {
      items.push({ text: `✅ ${hits.length > 1 ? "Acertaram" : "Acertou"}: ${hits.join(", ")}`, tone: hits.includes("Você") ? "good" : "info" });
    }
    for (const p of next.players) {
      if (p.bet === p.tricks) continue;
      const before = prev.players.find((x) => x.id === p.id);
      const damage = p.score - (before?.score ?? p.score);
      items.push({
        text: `❌ ${who(p.name)} errou: apostou ${p.bet}, fez ${p.tricks}${damage > 0 ? ` (+${pts(damage)} 💀)` : ""}`,
        tone: p.name === ctx.me ? "bad" : "info",
      });
    }
    const mine = roundResults.find((r) => r.name === ctx.me);
    if (mine) cues.push(mine.hit ? "hit" : "miss");
  }

  // ── votes to end
  const votedBefore = new Set(prev.endVote?.votes ?? []);
  for (const id of next.endVote?.votes ?? []) {
    if (votedBefore.has(id)) continue;
    const name = next.players.find((p) => p.id === id)?.name;
    if (name) items.push({ text: `🚩 ${who(name)} votou pra encerrar a partida`, tone: "special" });
  }

  // ── game over: fewest points wins
  if (next.phase === "game_over" && prev.phase !== "game_over") {
    const winner = [...next.players].sort((a, b) => a.score - b.score)[0];
    if (winner) items.push({ text: `🏁 Fim de jogo: ${winner.name === ctx.me ? "você venceu" : `${winner.name} venceu`}!`, tone: winner.name === ctx.me ? "good" : "special" });
    cues.push("over");
  }

  return { reset: newGame, items, cues, roundResults };
}
