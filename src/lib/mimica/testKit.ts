// Building Mímica matches in tests: who does the mime, which song came out on the card and where
// the turn stands, exactly as requested. Not a test file, it is imported by the *.test.ts.

import { SONGS, Song } from "./catalog";
import { MimicaState, createLobby, joinLobby, pickSong, startGame } from "./engine";

export function must<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error(`esperava ok, veio ${JSON.stringify(r)}`);
  return r as Extract<T, { ok: true }>;
}

export const ids = (n: number) => ["a", "b", "c", "d", "e", "f", "g", "h"].slice(0, n);

/** "Luck" generator that repeats the given list (values in [0,1)). */
export const seq = (values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

export const songNamed = (title: string): Song => {
  const song = SONGS.find((s) => s.title === title);
  if (!song) throw new Error(`música fora do catálogo: ${title}`);
  return song;
};

export function lobby(players: string[]): MimicaState {
  let s = createLobby();
  for (const id of players) s = must(joinLobby(s, { id, name: id.toUpperCase() })).state;
  return s;
}

export interface TurnSpec {
  players?: string[];
  rounds?: number;
  rng?: () => number;
  now?: number;
  /** Which mime of the match we are on (the rotation: 1 = 1st player, 2 = 2nd...). */
  turnNo?: number;
  /** Song that must be on the card (takes the place of the first option if it did not come out). */
  title?: string;
}

/** Match in the "picking" phase: whoever does the mime has not picked from the card yet. */
export function picking(spec: TurnSpec = {}): MimicaState {
  const players = spec.players ?? ids(3);
  let s = must(startGame({ ...lobby(players), rounds: spec.rounds ?? 2 }, spec.rng ?? (() => 0.5), spec.now ?? 0)).state;
  const n = spec.turnNo ?? 1;
  if (n > 1) s = { ...s, turnNo: n, turn: { ...s.turn!, n, mimerId: players[(n - 1) % players.length] } };
  if (spec.title) {
    const song = songNamed(spec.title);
    if (!s.turn!.card.includes(song.id)) s = { ...s, turn: { ...s.turn!, card: [song.id, ...s.turn!.card.slice(1)] } };
  }
  return s;
}

export interface MimeSpec extends TurnSpec {
  /** When the mime starts (server clock). */
  startedAt?: number;
}

/** Match in the "miming" phase with the requested song (default: the card's 1st). */
export function miming(spec: MimeSpec = {}): MimicaState {
  const p = picking(spec);
  const song = spec.title ? songNamed(spec.title) : SONGS[p.turn!.card[0]];
  return must(pickSong(p, p.turn!.mimerId, song.id, spec.startedAt ?? spec.now ?? 0)).state;
}
