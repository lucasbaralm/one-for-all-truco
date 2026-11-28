import { vi } from "vitest";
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
  { env = {}, storage: initialStorage }: { env?: Record<string, string>; storage?: Record<string, unknown> } = {}
) {
  const conns = new Map<string, FakeConn>();
  const store = new Map<string, unknown>(Object.entries(initialStorage ?? {}));
  const room = {
    id: "ABCD",
    env: { SUPABASE_URL: "http://supabase.test", SUPABASE_ANON_KEY: "anon", ...env },
    storage: {
      get: async (k: string) => store.get(k),
      put: async (k: string, v: unknown) => void store.set(k, v),
    },
    broadcast: (msg: string, without: string[] = []) => {
      for (const c of conns.values()) if (!without.includes(c.id)) c.send(msg);
    },
    getConnections: () => conns.values(),
  };
  const server = new RoomClass(room as unknown as RoomPort);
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
  return { server, conns, store, connect, say, drop };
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
