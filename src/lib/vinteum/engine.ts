// 21 (2 to 6 people against the house), with toy chips that are worth nothing outside the match. Everybody starts with the
// same pile and plays the same number of rounds; whoever ends with the most chips wins.
//
//  • Bet, get two cards, and ask for more or stop. Over 21 you lose the bet. Everybody plays at the same time.
//  • Dobrar: doubles the bet for exactly one more card.
//  • The house shows one card, draws until 17 and stops. 21 with the first two cards pays 3 for every 2.
//  • Out of chips, out of the match.
//
// The house's face down card and the deck never leave the server before the end of the round.

import type { Seat, SeatMessage, SeatResult, SeatServerMessage, Seated } from "@/lib/roomkit/seats";
import { fail, pickHost } from "@/lib/roomkit/seats";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
/** Changes when the saved state format changes (an old room goes back to the lobby instead of breaking). */
export const VINTEUM_VERSION = 1;
export const START_CHIPS = 100;
export const MIN_BET = 5;
export const BETS = [5, 10, 25, 50] as const;
export const ROUND_CHOICES = [5, 8, 12] as const;
export const HOUSE_STOPS = 17;

export const TIMING = {
  BET_MS: 15_000,
  PLAY_MS: 25_000,
  /** The house turns its card and draws, one card per HOUSE_CARD_MS on screen; then everybody reads the result. */
  HOUSE_CARD_MS: 700,
  RESULT_MS: 5500,
  BOT_MIN_MS: 700,
  BOT_MAX_MS: 1900,
  /** Once no person is playing anymore (out of chips or gone), the bots finish the match this much faster. */
  HURRY: 0.35,
  DISCONNECTED_MS: 3000,
} as const;

export const SUITS = ["♠", "♥", "♦", "♣"] as const;
export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;
/** A card is a number from 0 to 51. */
export const rankOf = (card: number) => RANKS[card % 13];
export const suitOf = (card: number) => SUITS[Math.floor(card / 13) % 4];

/** Best total of a hand; `soft` = an ace is counting as 11. */
export function total(cards: readonly number[]): { points: number; soft: boolean } {
  const hard = cards.reduce((n, c) => n + Math.min(10, (c % 13) + 1), 0);
  const soft = hard + 10 <= 21 && cards.some((c) => c % 13 === 0);
  return { points: soft ? hard + 10 : hard, soft };
}
export const isNatural = (cards: readonly number[]) => cards.length === 2 && total(cards).points === 21;

export type Outcome = "natural" | "win" | "push" | "lose" | "bust";

export interface VinteumPlayer extends Seat {
  chips: number;
  /** 0 = has not bet in this round. */
  bet: number;
  cards: number[];
  done: boolean;
  doubled: boolean;
  outcome: Outcome | null;
  /** Chips won or lost in the round (the bet itself not included when it comes back). */
  gain: number;
  /** Round in which the chips ended; 0 = still in. */
  outAt: number;
  naturals: number;
  won: number;
  /** The biggest pile of the match. */
  peak: number;
}

export type VinteumPhase = "lobby" | "betting" | "playing" | "result" | "game_over";
export type VinteumEvent = { t: "round"; n: number } | { t: "house"; points: number; natural: boolean } | { t: "result"; p: string; outcome: Outcome; gain: number } | { t: "broke"; p: string };

export interface Standing {
  playerId: string;
  name: string;
  chips: number;
  won: number;
  naturals: number;
  peak: number;
  outAt: number;
}

export interface VinteumState extends Seated<VinteumPlayer> {
  version: number;
  phase: VinteumPhase;
  rounds: number;
  round: number;
  /** SECRET. */
  deck: number[];
  /** The second one is SECRET until the result. */
  house: number[];
  deadline: number;
  events: VinteumEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
}

export type VinteumResult = SeatResult<VinteumState>;
const ok = (state: VinteumState): VinteumResult => ({ ok: true, state });

export type VinteumClientMessage = SeatMessage | { type: "set_rounds"; rounds: number } | { type: "bet"; amount: number } | { type: "hit" } | { type: "stand" } | { type: "double" };
export type VinteumServerMessage = SeatServerMessage<VinteumView>;

const CLEAN = { bet: 0, cards: [] as number[], done: false, doubled: false, outcome: null, gain: 0 };
export const newPlayer = (seat: Seat): VinteumPlayer => ({
  id: seat.id, name: seat.name, avatarUrl: seat.avatarUrl, bot: seat.bot, connected: seat.connected,
  ...CLEAN, chips: START_CHIPS, outAt: 0, naturals: 0, won: 0, peak: START_CHIPS,
});

export const createLobby = (): VinteumState => ({
  version: VINTEUM_VERSION, phase: "lobby", players: [], hostId: null, rounds: 8, round: 0, deck: [], house: [], deadline: 0,
  events: [], eventSeq: 0, winnerId: null, standings: null, gameNumber: 0,
});

export const setRounds = (state: VinteumState, rounds: number): VinteumResult =>
  state.phase !== "lobby" ? fail("not_in_lobby") : (ROUND_CHOICES as readonly number[]).includes(rounds) ? ok({ ...state, rounds }) : fail("bad_rounds");

const isIn = (p: VinteumPlayer) => p.outAt === 0;
/** Whoever the round is waiting for. */
export function waitingFor(state: VinteumState): VinteumPlayer[] {
  if (state.phase === "betting") return state.players.filter((p) => isIn(p) && p.bet === 0);
  if (state.phase === "playing") return state.players.filter((p) => p.bet > 0 && !p.done);
  return [];
}

function openRound(state: VinteumState, round: number, now: number): VinteumState {
  return {
    ...state,
    phase: "betting",
    round,
    deck: [],
    house: [],
    players: state.players.map((p) => ({ ...p, ...CLEAN })),
    deadline: now + TIMING.BET_MS,
    events: [{ t: "round", n: round }],
    eventSeq: state.eventSeq + 1,
  };
}

export const startGame = (state: VinteumState, now: number): VinteumResult =>
  ok(openRound({ ...state, players: state.players.map(newPlayer), winnerId: null, standings: null, gameNumber: state.gameNumber + 1 }, 1, now));

export function returnToLobby(state: VinteumState): VinteumState {
  const players = state.players.filter((p) => p.connected).map(newPlayer);
  return { ...createLobby(), rounds: state.rounds, players, hostId: pickHost(players, state.hostId), eventSeq: state.eventSeq, gameNumber: state.gameNumber };
}

/** Two decks, shuffled again on every round: counting cards doesn't pay. */
function deal(state: VinteumState, rng: () => number, now: number): VinteumState {
  const deck = Array.from({ length: 104 }, (_, i) => i % 52);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const players = state.players.map((p) => {
    if (p.bet === 0) return p;
    const cards = deck.splice(-2);
    return { ...p, cards, done: isNatural(cards) };
  });
  const house = deck.splice(-2);
  const next: VinteumState = { ...state, phase: "playing", players, house, deck, deadline: now + TIMING.PLAY_MS, events: [], eventSeq: state.eventSeq + 1 };
  return waitingFor(next).length === 0 ? settle(next, now) : next;
}

export function placeBet(state: VinteumState, id: string, amount: number, rng: () => number, now: number): VinteumResult {
  const me = state.players.find((p) => p.id === id);
  if (state.phase !== "betting") return fail("not_betting");
  if (!me || !isIn(me)) return fail("out");
  if (me.bet > 0) return fail("already_bet");
  // The last chips can always be bet, even if they are not a round number.
  if (!Number.isInteger(amount) || amount < Math.min(MIN_BET, me.chips) || amount > me.chips) return fail("bad_bet");
  const next = { ...state, players: state.players.map((p) => (p.id === id ? { ...p, bet: amount, chips: p.chips - amount } : p)) };
  return ok(waitingFor(next).length === 0 ? deal(next, rng, now) : next);
}

function act(state: VinteumState, id: string, now: number, change: (me: VinteumPlayer, deck: number[]) => Partial<VinteumPlayer> | string): VinteumResult {
  const me = state.players.find((p) => p.id === id);
  if (state.phase !== "playing") return fail("not_playing");
  if (!me || me.bet === 0) return fail("out");
  if (me.done) return fail("already_done");
  const deck = [...state.deck];
  const patch = change(me, deck);
  if (typeof patch === "string") return fail(patch);
  const next: VinteumState = { ...state, deck, players: state.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
  return ok(waitingFor(next).length === 0 ? settle(next, now) : next);
}

export const hit = (state: VinteumState, id: string, now: number) =>
  act(state, id, now, (me, deck) => {
    const cards = [...me.cards, deck.pop()!];
    return { cards, done: total(cards).points >= 21 };
  });
export const stand = (state: VinteumState, id: string, now: number) => act(state, id, now, () => ({ done: true }));
export const canDouble = (p: VinteumPlayer) => !p.done && p.cards.length === 2 && p.chips >= p.bet;
export const double = (state: VinteumState, id: string, now: number) =>
  act(state, id, now, (me, deck) => (canDouble(me) ? { cards: [...me.cards, deck.pop()!], chips: me.chips - me.bet, bet: me.bet * 2, doubled: true, done: true } : "cannot_double"));

/** The house plays and everybody is paid. */
function settle(state: VinteumState, now: number): VinteumState {
  const deck = [...state.deck];
  const house = [...state.house];
  // The house only draws against somebody it can still beat: whoever went over 21 already lost, and a natural is settled
  // by the house's first two cards.
  const alive = state.players.some((p) => p.bet > 0 && total(p.cards).points <= 21 && !isNatural(p.cards));
  while (alive && total(house).points < HOUSE_STOPS) house.push(deck.pop()!);
  const h = total(house).points;
  const natural = isNatural(house);
  const events: VinteumEvent[] = [{ t: "house", points: h, natural }];
  const players = state.players.map((p) => {
    if (p.bet === 0) return p;
    const mine = total(p.cards).points;
    const outcome: Outcome =
      mine > 21 ? "bust"
      : isNatural(p.cards) ? (natural ? "push" : "natural")
      : natural ? "lose"
      : h > 21 || mine > h ? "win"
      : mine === h ? "push"
      : "lose";
    const gain = outcome === "natural" ? Math.ceil(p.bet * 1.5) : outcome === "win" ? p.bet : outcome === "push" ? 0 : -p.bet;
    const chips = p.chips + p.bet + gain;
    events.push({ t: "result", p: p.id, outcome, gain });
    if (chips === 0) events.push({ t: "broke", p: p.id });
    return { ...p, chips, outcome, gain, done: true, won: p.won + (gain > 0 ? 1 : 0), naturals: p.naturals + (outcome === "natural" ? 1 : 0), peak: Math.max(p.peak, chips), outAt: chips === 0 ? state.round : 0 };
  });
  return { ...state, phase: "result", house, deck, players, deadline: now + (house.length - 1) * TIMING.HOUSE_CARD_MS + TIMING.RESULT_MS, events, eventSeq: state.eventSeq + 1 };
}

export function nextRound(state: VinteumState, now: number): VinteumResult {
  if (state.phase !== "result") return fail("not_now");
  if (state.round < state.rounds && state.players.filter(isIn).length > 1) return ok(openRound(state, state.round + 1, now));
  // Everybody may break in the same round: then who won more rounds comes first, and after that who had the biggest pile.
  const standings: Standing[] = state.players
    .map((p) => ({ playerId: p.id, name: p.name, chips: p.chips, won: p.won, naturals: p.naturals, peak: p.peak, outAt: p.outAt }))
    .sort((a, b) => b.chips - a.chips || b.outAt - a.outAt || b.won - a.won || b.peak - a.peak);
  return ok({ ...state, phase: "game_over", deadline: 0, standings, winnerId: standings[0].playerId, events: [], eventSeq: state.eventSeq + 1 });
}

// ── Bots (and whoever ran out of time) ─────────────────────────────────────

export function botBet(p: VinteumPlayer, rng: () => number): number {
  const share = p.bot === "hard" ? 0.15 : p.bot === "medium" ? 0.12 : 0.05 + rng() * 0.4;
  const wanted = BETS.filter((b) => b <= Math.max(MIN_BET, p.chips * share));
  return Math.min(p.chips, wanted[wanted.length - 1] ?? MIN_BET);
}

/** Medium and hard follow the usual table for the house's visible card; easy just gets nervous around 15. */
export function botMove(state: VinteumState, p: VinteumPlayer, rng: () => number): "hit" | "stand" | "double" {
  const { points, soft } = total(p.cards);
  const up = Math.min(10, (state.house[0] % 13) + 1);
  if (p.bot === "easy") return points < 14 + Math.floor(rng() * 4) ? "hit" : "stand";
  if (p.bot === "hard" && canDouble(p) && !soft && (points === 11 || (points === 10 && up >= 2 && up <= 9) || (points === 9 && up >= 3 && up <= 6))) return "double";
  if (soft) return points <= 17 || (points === 18 && (up >= 9 || up === 1)) ? "hit" : "stand";
  if (points <= 11) return "hit";
  if (points >= 17) return "stand";
  const houseWeak = up >= 2 && up <= 6;
  return houseWeak && (points > 12 || up >= 4) ? "stand" : "hit";
}

// ── What the clients see ───────────────────────────────────────────────────

export interface VinteumView extends Seated<VinteumPlayer> {
  phase: VinteumPhase;
  rounds: number;
  round: number;
  /** null = the card that is still face down. */
  house: (number | null)[];
  canDouble: boolean;
  deadline: number;
  events: VinteumEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
}

export function toView(state: VinteumState, viewerId: string | null): VinteumView {
  const me = state.players.find((p) => p.id === viewerId);
  return {
    phase: state.phase,
    players: state.players,
    hostId: state.hostId,
    rounds: state.rounds,
    round: state.round,
    house: state.house.map((c, i) => (state.phase === "playing" && i > 0 ? null : c)),
    canDouble: state.phase === "playing" && !!me && me.bet > 0 && canDouble(me),
    deadline: state.deadline,
    events: state.events,
    eventSeq: state.eventSeq,
    winnerId: state.winnerId,
    standings: state.standings,
    gameNumber: state.gameNumber,
  };
}
