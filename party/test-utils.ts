import { vi } from "vitest";
import type { Game } from "../src/lib/games";
import type { RoomEntry } from "../src/lib/rooms";
import type { TravelGroup } from "./room-link";
import type { Conn, ConnContext, RoomHandler, RoomPort } from "./room-types";

// Utilities for the room server tests: a "fake" room (only what
// GameRoom uses) and a "fake" Supabase (token "user:<name>" becomes the user
// <name>). Not a test file, it is imported by party/*.test.ts.

export class FakeConn {
  state: { username?: string } | null = null;
  sent: { type?: string; [k: string]: unknown }[] = [];
  closed: [number, string][] = [];
  constructor(readonly id: string) {}
  setState(s: { username?: string }) {
    this.state = s;
  }
  send(msg: string) {
    this.sent.push(JSON.parse(msg));
  }
  close(code: number, reason: string) {
    this.closed.push([code, reason]);
  }
  /** The last message of a type (e.g. "state") that the server sent to this connection. */
  last<T = unknown>(type: string): T | undefined {
    return this.sent.filter((m) => m.type === type).pop() as T | undefined;
  }
}

export function makeHarness<R extends RoomHandler>(
  RoomClass: new (room: RoomPort) => R,
  {
    env = {},
    storage: initialStorage,
    game = "ludo",
    id = "ABCD",
    sendGroup = async () => true,
  }: {
    env?: Record<string, string>;
    storage?: Record<string, unknown>;
    /** Which game the room says it is, and its code. */
    game?: Game;
    id?: string;
    /** The rooms of the other games (default: every one accepts the group). */
    sendGroup?: RoomPort["sendGroup"];
  } = {}
) {
  const conns = new Map<string, FakeConn>();
  const store = new Map<string, unknown>(Object.entries(initialStorage ?? {}));
  /** Groups this room sent away, and everything it told the room list. */
  const sentGroups: { game: Game; room: string; group: TravelGroup }[] = [];
  const published: (RoomEntry | null)[] = [];
  const room: RoomPort = {
    id,
    game,
    env: { SUPABASE_URL: "http://supabase.test", SUPABASE_ANON_KEY: "anon", ...env },
    storage: {
      get: async <T,>(k: string) => store.get(k) as T | undefined,
      put: async (k: string, v: unknown) => void store.set(k, v),
    },
    broadcast: (msg: string, without: string[] = []) => {
      for (const c of conns.values()) if (!without.includes(c.id)) c.send(msg);
    },
    getConnections: <S,>() => conns.values() as unknown as Iterable<Conn<S>>,
    sendGroup: async (to, code, group) => {
      sentGroups.push({ game: to, room: code, group });
      return sendGroup(to, code, group);
    },
    publish: (entry) => void published.push(entry),
  };
  const server = new RoomClass(room);
  const connect = async (name: string, token = `user:${name}`, claimed = name) => {
    const conn = new FakeConn(`c-${name}-${conns.size}`);
    conns.set(conn.id, conn);
    const ctx = { request: { url: `http://x/parties/test/ABCD?token=${token}&playerId=${claimed}` } };
    await server.onConnect!(conn as unknown as Conn, ctx as unknown as ConnContext);
    return conn;
  };
  const say = (conn: FakeConn, msg: object) => server.onMessage!(JSON.stringify(msg), conn as unknown as Conn);
  const drop = (conn: FakeConn) => {
    conns.delete(conn.id);
    server.onClose!(conn as unknown as Conn);
  };
  return { server, conns, store, connect, say, drop, sentGroups, published };
}

export interface SupabaseStubOptions {
  /** Rows of the rooms table (Fodinha keeps the game state there): room id → state. */
  roomRows?: Record<string, unknown>;
  /** Each upsert into rooms lands here. */
  roomWrites?: unknown[];
}

/**
 * Replaces the global fetch with a fake Supabase: token "user:<name>" becomes the
 * user <name>; writes to match_history land in `history`; the rooms table
 * (only Fodinha uses it) is read from `roomRows` and written to `roomWrites`.
 */
export function stubSupabase(history: unknown[], opts: SupabaseStubOptions = {}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
      if (url.endsWith("/auth/v1/user")) {
        const auth = (init?.headers as Record<string, string>).Authorization;
        const m = /^Bearer user:(.+)$/.exec(auth);
        if (!m) return new Response("{}", { status: 401 });
        return json({ user_metadata: { username: m[1] } });
      }
      if (url.includes("/rest/v1/match_history")) {
        history.push(JSON.parse(init!.body as string));
        return new Response("", { status: 201 });
      }
      if (url.includes("/rest/v1/rooms")) {
        if ((init?.method ?? "GET") === "GET") {
          const id = /id=eq.([^&]+)/.exec(url)?.[1] ?? "";
          const state = opts.roomRows?.[id];
          return json(state ? [{ state }] : []);
        }
        opts.roomWrites?.push(JSON.parse(init!.body as string));
        return new Response("", { status: 201 });
      }
      return json({}, 404);
    })
  );
}
