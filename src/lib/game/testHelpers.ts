// ─────────────────────────────────────────────────────────────────────────────
// TEST HELPERS: builds a GameState with hand-picked hands (vira, each
// player's cards, who starts) instead of depending on shuffleDeck()/luck to
// reproduce a specific matchup (e.g. "5 of hearts against 5 of clubs, no
// manilha"). It only uses the types and functions already exported by state-machine.ts/
// rules.ts: it neither changes nor duplicates the game logic, it only builds the initial
// state and plays the moves in sequence through the real functions
// (handlePlayCard/handleBet), so any test that uses this is
// exercising exactly the same code that runs in production.
//
// Typical usage:
//
//   const state = createTestState({
//     vira: { suit: 'diamonds', value: 'J' }, // the manilha becomes 'Q'
//     hands: [
//       { id: 'p1', cards: [{ suit: 'hearts', value: '5' }] },
//       { id: 'p2', cards: [{ suit: 'clubs', value: '5' }] },
//       { id: 'p3', cards: [{ suit: 'spades', value: '4' }] },
//       { id: 'p4', cards: [{ suit: 'diamonds', value: '4' }] },
//     ],
//   });
//   const result = playCards(state, [
//     { playerId: 'p1', cardIndex: 0 },
//     { playerId: 'p2', cardIndex: 0 },
//     { playerId: 'p3', cardIndex: 0 },
//     { playerId: 'p4', cardIndex: 0 },
//   ]);
//   getTrickWinner(result) // -> 'p2' (clubs-5 beats hearts-5, even playing later)
// ─────────────────────────────────────────────────────────────────────────────

import { Card } from './rules';
import { GameState, PlayerState, handlePlayCard, handleBet } from './state-machine';

export interface TestHandSpec {
  id: string;
  name?: string;
  cards: Card[];
  bet?: number | null;
  score?: number;
  tricks?: number;
  wonCards?: Card[][];
}

export interface CreateTestStateOptions {
  vira: Card;
  hands: TestHandSpec[];
  /** Index of who plays/bets first. Default: 0. */
  currentPlayerIndex?: number;
  /** Index of the dealer (only matters for who starts the *next* round). Default: 0. */
  dealerIndex?: number;
  /** 'playing' (default, ready to play cards) or 'betting' (ready to bet). */
  phase?: 'betting' | 'playing';
  /** Cards already on the table before the test's plays (rarely needed). */
  tableCards?: { playerId: string; card: Card }[];
}

/**
 * Builds a GameState ready for a deterministic test: hands, vira and play order
 * exactly as specified, with no draw involved.
 * By default it already enters the 'playing' phase with bet 0 for everyone (the bet
 * value does not affect who wins the trick); pass `phase: 'betting'` if the
 * test is specifically about the betting phase.
 */
export function createTestState(opts: CreateTestStateOptions): GameState {
  const phase = opts.phase ?? 'playing';
  const players: PlayerState[] = opts.hands.map((h) => ({
    id: h.id,
    name: h.name ?? h.id,
    score: h.score ?? 0,
    bet: phase === 'betting' ? (h.bet ?? null) : (h.bet ?? 0),
    tricks: h.tricks ?? 0,
    cards: h.cards,
    wonCards: h.wonCards ?? [],
  }));

  const currentRoundCards = Math.max(...opts.hands.map((h) => h.cards.length), 1);

  return {
    phase,
    players,
    currentRoundCards,
    roundDirection: 'up',
    dealerIndex: opts.dealerIndex ?? 0,
    currentPlayerIndex: opts.currentPlayerIndex ?? 0,
    vira: opts.vira,
    tableCards: opts.tableCards ?? [],
    maxCardsLimit: 5,
    endVote: null,
  };
}

/**
 * Applies a sequence of card plays in order, through the real
 * handlePlayCard function; each entry must be exactly whoever has the turn
 * (currentPlayerIndex), otherwise the play is silently ignored (same
 * behavior as handlePlayCard in production, so this also serves to
 * test that an out-of-order play really does nothing).
 */
export function playCards(
  state: GameState,
  plays: { playerId: string; cardIndex: number }[]
): GameState {
  return plays.reduce((s, p) => handlePlayCard(s, p.playerId, p.cardIndex), state);
}

/** Same idea as playCards, but for bets (handleBet). */
export function placeBets(
  state: GameState,
  bets: { playerId: string; bet: number }[]
): GameState {
  return bets.reduce((s, b) => handleBet(s, b.playerId, b.bet), state);
}

/**
 * Finds who won the last trick completed in this state: compares
 * each player's `tricks` with the value given in `before` (the state before
 * the plays, or an id->tricks Record) and returns the id of whoever went up.
 * Returns null if nobody went up (trick not closed yet, e.g. a player was missing).
 */
export function getTrickWinner(
  after: GameState,
  before: GameState | Record<string, number>
): string | null {
  const beforeTricks: Record<string, number> = Array.isArray((before as GameState).players)
    ? Object.fromEntries((before as GameState).players.map((p) => [p.id, p.tricks]))
    : (before as Record<string, number>);

  const winner = after.players.find((p) => p.tricks > (beforeTricks[p.id] ?? 0));
  return winner?.id ?? null;
}
