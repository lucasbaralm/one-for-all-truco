import type { Conn, RoomPort } from "./room-types";
import { type Game, GAMES, isGame, randomRoomCode } from "../src/lib/games";
import type { RoomEntry, RoomPhase } from "../src/lib/rooms";
import type { RoomMovedMessage } from "../src/lib/party-codes";

// What ties a room to the OTHER rooms, for every game (GameRoom and Fodinha both use it):
//  • "change game": the host takes everybody to a room of another game. The old room asks the new one to keep the
//    seats (receiveGroup, server to server, so nobody can fake who the host is), then tells every connection where to
//    go. The address of the new room stays saved here for a while: whoever was reconnecting, or opens the old link,
//    is sent there too;
//  • the live room list of the home page: the room tells the directory what it looks like when that changes, and
//    repeats it from time to time (the directory forgets rooms that went silent).

const MOVED_KEY = "moved";
/** For how long the old room sends people to the new one. After that the code is free again. */
export const MOVED_TTL_MS = 6 * 60 * 60 * 1000;
/** How many codes to try before giving up (the first one is the room's own code). */
const CODE_ATTEMPTS = 5;
/** The directory drops a room it hasn't heard from in DIRECTORY_TTL_MS (party/directory.ts); this must be well below. */
export const HEARTBEAT_MS = 60_000;

/** One person who changes rooms. The id is the verified name. */
export interface Traveler {
  id: string;
  avatarUrl: string | null;
}

/** The group that arrives: whoever comes first is the host of the new room. */
export interface TravelGroup {
  players: Traveler[];
}

/** What every game's state has in common. */
export interface RoomLike {
  phase: string;
  hostId: string | null;
  players: { id: string; name: string; avatarUrl?: string | null; connected: boolean; bot?: unknown }[];
}

export const isBotPlayer = (p: { id: string; bot?: unknown }) => !!p.bot || p.id.startsWith("bot:");

interface Moved {
  game: Game;
  room: string;
  by: string;
  at: number;
}

export type ChangeGameError = "not_host" | "unknown_game" | "same_game" | "already_moving" | "no_room";

/** The host first, then the others in seat order; only as many as fit in the new game (the rest go to watch). */
export function travelGroup(hostId: string, travelers: Traveler[], game: Game): TravelGroup {
  const host = travelers.filter((p) => p.id === hostId);
  const rest = travelers.filter((p) => p.id !== hostId);
  const { max } = GAMES[game];
  return { players: [...host, ...rest].slice(0, max ?? undefined) };
}

export class RoomLink {
  private moved: Moved | null = null;
  private moving = false;
  private lastReport: string | null = null;
  private phase: RoomPhase | null = null;
  private since = 0;
  private heartbeat: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly room: RoomPort) {}

  // ── Changing game ────────────────────────────────────────────────────────

  async restore() {
    this.moved = (await this.room.storage.get<Moved | null>(MOVED_KEY)) ?? null;
  }

  /** Where everybody went, or null. An old address expires: `expired` runs so the room can start from scratch. */
  destination(expired: () => void): Moved | null {
    if (this.moved && Date.now() - this.moved.at > MOVED_TTL_MS) {
      this.clearMoved();
      expired();
    }
    return this.moved;
  }

  /** Did everybody leave this room for another one? */
  get isMoved() {
    return this.moved !== null;
  }

  clearMoved() {
    if (!this.moved) return;
    this.moved = null;
    void this.room.storage.put(MOVED_KEY, null);
  }

  sendTo(connection: Conn) {
    if (this.moved) connection.send(this.movedMessage(this.moved));
  }

  private movedMessage(m: Moved): string {
    return JSON.stringify({ type: "moved", game: m.game, room: m.room, by: m.by } satisfies RoomMovedMessage);
  }

  /**
   * Takes the group to a room of `target`. Tries this room's own code first (the group keeps the code it already
   * knows) and random ones when a room with that code is in use in the other game. On success every connection was told.
   */
  async changeGame(by: string, target: unknown, hostId: string | null, travelers: Traveler[]): Promise<ChangeGameError | null> {
    if (by !== hostId) return "not_host";
    if (!isGame(target)) return "unknown_game";
    if (target === this.room.game) return "same_game";
    if (this.moving || this.moved) return "already_moving";
    this.moving = true;
    try {
      const group = travelGroup(by, travelers, target);
      for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
        const code = attempt === 0 ? this.room.id : randomRoomCode();
        if (!(await this.room.sendGroup(target, code, group))) continue;
        this.moved = { game: target, room: code, by, at: Date.now() };
        void this.room.storage.put(MOVED_KEY, this.moved);
        this.report(null);
        this.room.broadcast(this.movedMessage(this.moved));
        return null;
      }
      return "no_room";
    } catch (e) {
      console.error("change game failed", e);
      return "no_room";
    } finally {
      this.moving = false;
    }
  }

  // ── Room list ────────────────────────────────────────────────────────────

  /** What the room looks like now (null = nobody here, out of the list). Only sends when something changed. */
  report(view: Omit<RoomEntry, "game" | "room" | "since"> | null) {
    if (view && view.phase !== this.phase) {
      this.phase = view.phase;
      this.since = Date.now();
    }
    if (!view) this.phase = null;
    const entry: RoomEntry | null = view ? { game: this.room.game, room: this.room.id, since: this.since, ...view } : null;
    const signature = entry ? JSON.stringify(entry) : null;
    if (signature === this.lastReport) return;
    this.lastReport = signature;
    this.room.publish(entry);
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = entry ? setInterval(() => this.room.publish(entry), HEARTBEAT_MS) : null;
  }
}

/** The list entry of a room whose state looks like the games' (null = nobody connected, or no person seated). */
export function describeRoom(state: RoomLike, phase: RoomPhase, connected: ReadonlySet<string>): Omit<RoomEntry, "game" | "room" | "since"> | null {
  if (connected.size === 0 || !state.players.some((p) => !isBotPlayer(p))) return null;
  const seated = new Set(state.players.map((p) => p.id));
  return {
    phase,
    host: state.players.find((p) => p.id === state.hostId)?.name ?? null,
    players: state.players.map((p) => ({ name: p.name, avatarUrl: p.avatarUrl ?? null, bot: isBotPlayer(p), connected: isBotPlayer(p) || connected.has(p.id) })),
    watchers: [...connected].filter((id) => !seated.has(id)).length,
  };
}
