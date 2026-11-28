// Assembling Monopoly / Banco Imobiliário matches in tests: dice, square owners, money and
// decks exactly as requested (instead of depending on a draw). It is not a test file, it is
// imported by the *.test.ts.

import {
  BOT_PREFIX,
  MonoState,
  Result,
  addBot,
  createLobby,
  joinLobby,
  roll,
  startGame,
} from "./engine";
import { DeckId, EditionId, Square, getEdition } from "./editions";

export function must<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error(`esperava ok, veio ${JSON.stringify(r)}`);
  return r as Extract<T, { ok: true }>;
}

export const ids = (n: number) => ["a", "b", "c", "d", "e", "f"].slice(0, n);

/** Faces of the dice in the order they are requested (each rng() becomes ONE face). */
export function faces(...f: number[]): () => number {
  let i = 0;
  return () => (f[i++ % f.length] - 1) / 6 + 0.01;
}

export function lobby(edition: EditionId, players: string[]): MonoState {
  let s = createLobby(edition);
  for (const id of players) s = must(joinLobby(s, { id, name: id.toUpperCase() })).state;
  return s;
}

export interface GameSpec {
  edition?: EditionId;
  players?: string[];
  /** Duration in rounds (0 = until bankruptcy). */
  limit?: number;
}

/** Match in progress, it is the first player's turn and the decks are in order (0, 1, 2...). */
export function game(spec: GameSpec = {}): MonoState {
  const edition = spec.edition ?? "monopoly";
  let s = lobby(edition, spec.players ?? ids(3));
  // straight on the state: the tests use short limits (1, 2 rounds) that the real room does not offer
  if (spec.limit) s = { ...s, settings: { limit: spec.limit } };
  s = must(startGame(s, () => 0)).state;
  const ed = getEdition(edition);
  return {
    ...s,
    turn: 0,
    decks: { chance: ed.decks.chance.map((_, i) => i), chest: ed.decks.chest.map((_, i) => i) },
    events: [],
  };
}

/** Match with bots (everyone except the first). */
export function lobbyWithBots(edition: EditionId, humans: string[], bots: number): MonoState {
  let s = lobby(edition, humans);
  for (let i = 0; i < bots; i++) s = must(addBot(s, "medium")).state;
  return s;
}

export const botIdOf = (n: number) => `${BOT_PREFIX}${n}`;

// ── Targeted state editing ─────────────────────────────────────────────────

export function withPlayer(s: MonoState, id: string, patch: Partial<MonoState["players"][number]>): MonoState {
  return { ...s, players: s.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
}
export const withCash = (s: MonoState, id: string, cash: number) => withPlayer(s, id, { cash });
export const at = (s: MonoState, id: string, pos: number) => withPlayer(s, id, { pos });

/** Gives the square to someone (and, optionally, houses/mortgage). */
export function own(s: MonoState, idx: number, owner: string | null, patch: { houses?: number; mortgaged?: boolean } = {}): MonoState {
  return { ...s, props: s.props.map((p, i) => (i === idx ? { ...p!, owner, houses: patch.houses ?? 0, mortgaged: patch.mortgaged ?? false } : p)) };
}
export function ownAll(s: MonoState, owner: string, idxs: number[], patch: { houses?: number } = {}): MonoState {
  return idxs.reduce((acc, i) => own(acc, i, owner, patch), s);
}

export const withDeck = (s: MonoState, deck: DeckId, order: number[]): MonoState => ({ ...s, decks: { ...s.decks, [deck]: order } });

/** Index of the first card of the deck whose effect matches `pred`. */
export function cardIndex(edition: EditionId, deck: DeckId, pred: (fx: ReturnType<typeof getEdition>["decks"][DeckId][number]["fx"]) => boolean): number {
  const i = getEdition(edition).decks[deck].findIndex((c) => pred(c.fx));
  if (i < 0) throw new Error("carta não encontrada");
  return i;
}

/** Position of a square by name. */
export function squareIndex(edition: EditionId, name: string): number {
  const i = getEdition(edition).squares.findIndex((sq) => "name" in sq && sq.name === name);
  if (i < 0) throw new Error(`casa não encontrada: ${name}`);
  return i;
}

export const squareOf = (edition: EditionId, i: number): Square => getEdition(edition).squares[i];

/** Two dice (a, b) that sum to `dist`, with no double when possible (2 and 12 only exist as a double). */
export function pairFor(dist: number): [number, number] {
  if (dist < 2 || dist > 12) throw new Error("distância fora de 2–12");
  if (dist === 2) return [1, 1];
  if (dist === 12) return [6, 6];
  const a = Math.floor(dist / 2);
  const b = dist - a;
  // even dist: a === b (double) → 1 less, 1 more
  return a === b ? [a - 1, b + 1] : [a, b];
}

/** Rolls so that the piece moves `dist` squares. */
export function rollBy(s: MonoState, actor: string, dist: number, rng?: () => number): Result {
  const [a, b] = pairFor(dist);
  return roll(s, actor, rng ?? faces(a, b));
}

/** Rolls a double (v, v). */
export const rollDouble = (s: MonoState, actor: string, v: number) => roll(s, actor, faces(v, v));
