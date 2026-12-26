import { type RoomEntry, roomKey } from "../src/lib/rooms";
import { type AuthEnv, type AuthResult, userOfToken } from "./supabaseAuth";

// The live list of rooms (home page). ONE instance for the whole site (the "Directory" binding, worker/directory.ts):
// every room tells it what it looks like (party/room-link.ts) and the Worker reads it on GET /rooms. Kept in memory
// only: rooms with people in them repeat themselves every minute, so a restart fills itself again.

/** Forgets a room that went silent (its server died without saying goodbye). More than two missed heartbeats. */
export const DIRECTORY_TTL_MS = 150_000;
/** The home page asks every few seconds: a token already checked is trusted for this long. */
const TOKEN_TTL_MS = 5 * 60_000;
const MAX_TOKENS = 500;

export class RoomDirectory {
  private rooms = new Map<string, { entry: RoomEntry; at: number }>();
  private tokens = new Map<string, number>();

  constructor(private readonly env: AuthEnv) {}

  report(entry: RoomEntry) {
    this.rooms.set(roomKey(entry), { entry, at: Date.now() });
  }

  remove(key: string) {
    this.rooms.delete(key);
  }

  list(): RoomEntry[] {
    const oldest = Date.now() - DIRECTORY_TTL_MS;
    for (const [key, r] of this.rooms) if (r.at < oldest) this.rooms.delete(key);
    return [...this.rooms.values()].map((r) => r.entry);
  }

  /** Only someone logged in may see who is playing where. */
  async listFor(token: string | null): Promise<{ rooms: RoomEntry[] } | Extract<AuthResult, { error: string }>> {
    const known = token ? this.tokens.get(token) : undefined;
    if (!token || known === undefined || known < Date.now()) {
      const auth = await userOfToken(this.env, token);
      if ("error" in auth) return auth;
      if (this.tokens.size >= MAX_TOKENS) this.tokens.clear();
      this.tokens.set(token!, Date.now() + TOKEN_TTL_MS);
    }
    return { rooms: this.list() };
  }
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "authorization",
  "access-control-max-age": "86400",
};

/** GET /rooms with `Authorization: Bearer <Supabase access token>`. */
export async function handleRoomsRequest(request: Request, listFor: RoomDirectory["listFor"]): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" } });
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const token = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? null;
  const result = await listFor(token);
  if ("error" in result) return json({ error: result.error }, result.error === "invalid" ? 401 : 503);
  return json(result);
}
