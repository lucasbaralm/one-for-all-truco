// Setting up Forca games in tests: who chooses, the word, who already guessed what and
// whose turn it is exactly as requested. Not a test file, it is imported by the *.test.ts.

import { ForcaState, Guess, MAX_LIVES, chooseWord, createLobby, joinLobby, startGame } from "./engine";
import { normalize } from "./words";

export function must<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error(`esperava ok, veio ${JSON.stringify(r)}`);
  return r as Extract<T, { ok: true }>;
}

export const ids = (n: number) => ["a", "b", "c", "d"].slice(0, n);

export function lobby(players: string[]): ForcaState {
  let s = createLobby();
  for (const id of players) s = must(joinLobby(s, { id, name: id.toUpperCase() })).state;
  return s;
}

export interface ChoosingSpec {
  players?: string[];
  rounds?: number;
  /** Which word of the game we are on (the chooser rotates: word 1 = 1st player, 2 = 2nd...). */
  roundNo?: number;
  now?: number;
}

/** Game in the "choosing" phase: someone needs to type the word. */
export function choosing(spec: ChoosingSpec = {}): ForcaState {
  const players = spec.players ?? ids(3);
  let s = must(startGame({ ...lobby(players), rounds: spec.rounds ?? 5 }, spec.now ?? 0)).state;
  const n = spec.roundNo ?? 1;
  if (n > 1) {
    const idx = (n - 1) % players.length;
    s = { ...s, roundNo: n, chooserId: players[idx], turn: idx };
  }
  return s;
}

export interface GameSpec extends ChoosingSpec {
  word: string;
  /** Letters already guessed (right or wrong), by the first guesser. */
  guessed?: string[];
  lives?: number;
  /** Index of who guesses now (default: the first after whoever chose). */
  turn?: number;
}

/** Game in the "playing" phase with the word exactly as requested. */
export function game(spec: GameSpec): ForcaState {
  const c = choosing(spec);
  const s = must(chooseWord(c, c.chooserId!, spec.word, spec.now ?? 0)).state;
  const first = s.players[s.turn].id;
  const norm = s.round!.norm;
  const guesses: Guess[] = (spec.guessed ?? []).map((l) => ({ letter: normalize(l), by: first, hits: [...norm].filter((ch) => ch === normalize(l)).length }));
  return { ...s, turn: spec.turn ?? s.turn, round: { ...s.round!, guesses, lives: spec.lives ?? MAX_LIVES } };
}
