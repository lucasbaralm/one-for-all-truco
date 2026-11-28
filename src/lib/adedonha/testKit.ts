// Builds Adedonha matches for the tests: the table, the categories, the letter and everybody's
// answers exactly as asked. Not a test file: the *.test.ts files import it.

import { mulberry32 } from "../random";
import { AdedonhaSettings, AdedonhaState, beginWriting, createLobby, joinLobby, lockAnswers, startGame, timeUp } from "./engine";

export function must<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error(`esperava ok, veio ${JSON.stringify(r)}`);
  return r as Extract<T, { ok: true }>;
}

/** "a", "b", "c"... (up to 10). */
export const ids = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i));

/** The categories most tests use (3 is the minimum). */
export const TEST_CATEGORIES = ["nome", "animal", "cor"];

export function lobby(players: string[], settings: Partial<AdedonhaSettings> = {}): AdedonhaState {
  let s = createLobby();
  for (const id of players) s = must(joinLobby(s, { id, name: id.toUpperCase() })).state;
  return { ...s, settings: { ...s.settings, selected: [...TEST_CATEGORIES], ...settings } };
}

export interface WritingSpec {
  players?: string[];
  settings?: Partial<AdedonhaSettings>;
  /** Forces the round's letter. */
  letter?: string;
  /** player → category → answer. */
  answers?: Record<string, Record<string, string>>;
  now?: number;
  seed?: number;
}

/** A match in the "writing" phase of round 1, with the letter and answers as asked. */
export function writing(spec: WritingSpec = {}): AdedonhaState {
  const players = spec.players ?? ids(3);
  const now = spec.now ?? 0;
  let s = must(startGame(lobby(players, spec.settings), mulberry32(spec.seed ?? 1), now)).state;
  if (spec.letter) s = { ...s, round: { ...s.round!, letter: spec.letter }, usedLetters: [spec.letter] };
  s = must(beginWriting(s, now)).state;
  return { ...s, round: { ...s.round!, answers: spec.answers ?? {} } };
}

export interface ReviewSpec extends WritingSpec {
  /** author → category → who flagged it. */
  flags?: Record<string, Record<string, string[]>>;
  ready?: string[];
}

/** A match in the review of round 1 (the timer ran out), with the answers and flags as asked. */
export function reviewing(spec: ReviewSpec = {}): AdedonhaState {
  const now = spec.now ?? 0;
  const s = must(lockAnswers(must(timeUp(writing(spec), now)).state, now)).state;
  return { ...s, round: { ...s.round!, flags: spec.flags ?? {}, ready: spec.ready ?? [] } };
}
