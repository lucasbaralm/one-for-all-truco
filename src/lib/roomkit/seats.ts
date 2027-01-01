// The waiting room every newer game shares: who sits where, who the host is, bots, and the "me against bots" link. Pure
// functions over the part of a game's state that is about seats; each game says how a new player of its own looks.

export type BotLevel = "easy" | "medium" | "hard";
export const BOT_LEVELS: readonly BotLevel[] = ["easy", "medium", "hard"];
export const BOT_LEVEL_LABEL: Record<BotLevel, string> = { easy: "Fácil", medium: "Médio", hard: "Difícil" };
export const BOT_PREFIX = "bot:";

export interface Seat {
  id: string;
  name: string;
  avatarUrl?: string | null;
  bot?: BotLevel;
  connected: boolean;
}

export interface Seated<P extends Seat = Seat> {
  phase: string;
  players: P[];
  hostId: string | null;
}

export type SeatResult<S> = { ok: true; state: S } | { ok: false; error: string };
export const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export function pickHost(players: readonly Seat[], current: string | null): string | null {
  if (players.some((p) => p.id === current && !p.bot)) return current;
  return players.find((p) => !p.bot)?.id ?? null;
}

export function joinSeat<P extends Seat, S extends Seated<P>>(state: S, who: { id: string; name: string; avatarUrl?: string | null }, max: number, make: (seat: Seat) => P): SeatResult<S> {
  const avatarUrl = who.avatarUrl ?? null;
  if (state.players.some((p) => p.id === who.id)) {
    const players = state.players.map((p) => (p.id === who.id ? { ...p, name: who.name, avatarUrl, connected: true } : p));
    return { ok: true, state: { ...state, players, hostId: pickHost(players, state.hostId) } };
  }
  if (state.phase !== "lobby") return fail("game_in_progress");
  if (state.players.length >= max) return fail("room_full");
  const players = [...state.players, make({ id: who.id, name: who.name, avatarUrl, connected: true })];
  return { ok: true, state: { ...state, players, hostId: pickHost(players, state.hostId) } };
}

/** The same object when nothing changed. */
export function setConnected<P extends Seat, S extends Seated<P>>(state: S, id: string, connected: boolean): S {
  const p = state.players.find((x) => x.id === id && !x.bot);
  if (!p || p.connected === connected) return state;
  return { ...state, players: state.players.map((x) => (x.id === id ? { ...x, connected } : x)) };
}

/** Frees the seat in the lobby; in a running match it only marks the person as gone. */
export function leaveSeat<P extends Seat, S extends Seated<P>>(state: S, id: string): S {
  if (state.phase !== "lobby") return setConnected<P, S>(state, id, false);
  const players = state.players.filter((p) => p.id !== id);
  return { ...state, players, hostId: pickHost(players, state.hostId) };
}

export function addBotSeat<P extends Seat, S extends Seated<P>>(state: S, level: unknown, max: number, names: readonly string[], make: (seat: Seat) => P): SeatResult<S> {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!BOT_LEVELS.includes(level as BotLevel)) return fail("bad_level");
  if (state.players.length >= max) return fail("room_full");
  let n = 1;
  while (state.players.some((p) => p.id === `${BOT_PREFIX}${n}`)) n++;
  const bot = make({ id: `${BOT_PREFIX}${n}`, name: names[(n - 1) % names.length], avatarUrl: null, bot: level as BotLevel, connected: true });
  return { ok: true, state: { ...state, players: [...state.players, bot] } };
}

export function setBotSeatLevel<P extends Seat, S extends Seated<P>>(state: S, botId: string, level: unknown): SeatResult<S> {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!BOT_LEVELS.includes(level as BotLevel)) return fail("bad_level");
  if (!state.players.some((p) => p.id === botId && p.bot)) return fail("not_a_bot");
  return { ok: true, state: { ...state, players: state.players.map((p) => (p.id === botId ? { ...p, bot: level as BotLevel } : p)) } };
}

/** The messages about seats, the same in every game that uses SeatController. */
export type SeatMessage =
  | { type: "join"; name: string; avatarUrl?: string | null }
  | { type: "add_bot"; level: BotLevel }
  | { type: "remove_bot"; botId: string }
  | { type: "set_bot_level"; botId: string; level: BotLevel }
  | { type: "kick"; playerId: string }
  | { type: "leave" }
  | { type: "start" }
  | { type: "rematch" }
  | { type: "emoji"; emoji: string };

/** What the server always sends (each game adds its own). `now` = the server clock, for the countdowns. */
export type SeatServerMessage<V> = { type: "state"; state: V; now: number } | { type: "emoji"; emoji: string; fromPlayerId: string } | { type: "error"; error: string };

export const SEAT_ERROR_LABEL: Record<string, string> = {
  room_full: "A sala está cheia.",
  game_in_progress: "A partida já começou. Você está assistindo.",
  not_host: "Só o host pode fazer isso.",
  not_enough_players: "Precisa de pelo menos 2 jogadores (ou bots).",
  not_your_turn: "Calma, ainda não é a sua vez.",
};

/** ?bots=3&level=hard: "me against bots". `max` = bots that fit; undefined = not that kind of room. */
export function parseBots(params: { bots?: string; level?: string }, max: number): { bots: number; level: BotLevel } | undefined {
  if (params.bots === undefined) return undefined;
  const level: BotLevel = params.level === "easy" || params.level === "hard" ? params.level : "medium";
  return { bots: Math.min(max, Math.max(1, Number.parseInt(params.bots, 10) || 1)), level };
}

/** What the owner of an "against bots" room sends as soon as it is born. `extra` = the game's own settings, first. */
export const botMessages = <M>({ bots, level }: { bots: number; level: BotLevel }, extra: M[] = []): (M | SeatMessage)[] => [
  ...extra,
  ...Array.from({ length: bots }, (): SeatMessage => ({ type: "add_bot", level })),
  { type: "start" },
];
