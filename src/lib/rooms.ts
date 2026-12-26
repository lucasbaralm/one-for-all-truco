// The live room list (home page): what a room tells about itself, and how the list is sorted and labeled. Shared by the
// room servers (party/room-link.ts, party/directory.ts) and the screen (src/components/rooms/RoomList.tsx).

import { GAMES, type Game } from "./games";

/** open = in the lobby; playing = a match is on; over = showing the result. */
export type RoomPhase = "open" | "playing" | "over";

export interface RoomPerson {
  name: string;
  avatarUrl: string | null;
  bot: boolean;
  connected: boolean;
}

export interface RoomEntry {
  game: Game;
  /** The room code (what goes in the URL). */
  room: string;
  phase: RoomPhase;
  host: string | null;
  players: RoomPerson[];
  /** People connected without a seat. */
  watchers: number;
  /** When the room got into this phase (ms). */
  since: number;
}

export const roomKey = (e: Pick<RoomEntry, "game" | "room">) => `${e.game}:${e.room}`;

/** What a click on the room does for this person. */
export type RoomAction = "back" | "join" | "watch";

export function isFull(e: RoomEntry): boolean {
  const { max } = GAMES[e.game];
  return max !== null && e.players.length >= max;
}

export function roomAction(e: RoomEntry, me: string | null): RoomAction {
  if (me && e.players.some((p) => !p.bot && p.name === me)) return "back";
  return e.phase === "open" && !isFull(e) ? "join" : "watch";
}

/** Rooms I can still join first, then full lobbies, then the running ones; the newest first in each group. */
export function sortRooms(rooms: RoomEntry[], me: string | null): RoomEntry[] {
  const rank = (e: RoomEntry) => {
    const action = roomAction(e, me);
    if (action === "back") return 0;
    if (action === "join") return 1;
    return e.phase === "open" ? 2 : 3;
  };
  return [...rooms].sort((a, b) => rank(a) - rank(b) || b.since - a.since || roomKey(a).localeCompare(roomKey(b)));
}

/** "3 abertas, 1 já começou" (only the parts that exist). */
export function roomsSummary(rooms: RoomEntry[]): string {
  const open = rooms.filter((r) => r.phase === "open").length;
  const started = rooms.length - open;
  return [
    open > 0 && `${open} ${open === 1 ? "aberta" : "abertas"}`,
    started > 0 && `${started} já ${started === 1 ? "começou" : "começaram"}`,
  ]
    .filter(Boolean)
    .join(", ");
}

/** "há instantes", "há 3 min", "há 2 h". */
export function sinceLabel(since: number, now: number): string {
  const min = Math.floor(Math.max(0, now - since) / 60_000);
  if (min < 1) return "há instantes";
  return min < 60 ? `há ${min} min` : `há ${Math.floor(min / 60)} h`;
}
