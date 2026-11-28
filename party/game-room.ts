import type { Conn, ConnContext, RoomHandler, RoomPort } from "./room-types";
import {
  AUTH_UNAVAILABLE_CLOSE_CODE,
  KICKED_CLOSE_CODE,
  UNAUTHORIZED_CLOSE_CODE,
} from "../src/lib/party-codes";
import { type AdminEnv, serverWriteHeaders } from "./supabaseAdmin";
import { type WakeEnv, wakeSupabase } from "./supabaseWake";

// Base of the room servers for games with rooms (Ludo, Dobble...). Each game brings only
// what is its own: the controller (rules), how to serialize the state for the
// clients and the history line; everything that is "room" lives here:
//  • authentication via the Supabase token (login refused × Supabase down);
//  • the verified identity of the connection is the only one that counts (never what the
//    client claims to be);
//  • lobby grace period (a refresh doesn't cost the seat), a player dropped mid-
//    game just becomes "disconnected", an empty room pauses everything;
//  • state saved in the room's own storage (no new Supabase table) and
//    result written to match_history.

export type GameRoomEnv = WakeEnv & AdminEnv;

/** What the base needs from a game controller. */
export interface RoomController<S> {
  state: S;
  dispatch(actorId: string, message: never): { ok: true; state: S } | { ok: false; error: string };
  setConnected(id: string, connected: boolean): void;
  leave(id: string): void;
  setPaused(paused: boolean): void;
}

export interface ControllerHooks<S> {
  onChange: (state: S) => void;
  onKick: (playerId: string) => void;
}

const STATE_KEY = "state";
// Whoever drops out of the lobby (closed the tab, refresh) has this long to come back before
// losing the seat.
const LOBBY_GRACE_MS = 15_000;
const MAX_AVATAR_URL_LENGTH = 600;
// How long to wait for Supabase to answer on the login check. Must be shorter
// than the time the browser waits for the connection to open (4s in partysocket),
// otherwise it gives up before receiving the reason for the close.
const AUTH_TIMEOUT_MS = 3000;

// WebRTC signals the server relays (see src/lib/call/signaling.ts) and the maximum size of a message
// (an SDP with video and audio is about 5 KB; each ICE candidate, about 300 bytes).
const RTC_SIGNAL_KINDS = new Set(["hello", "offer", "answer", "ice", "bye", "media"]);
const MAX_RTC_PAYLOAD = 32_000;

type AuthResult = { username: string } | { error: "invalid" | "unavailable" };
type ConnState = { username?: string };

export abstract class GameRoom<S> implements RoomHandler {
  protected controller: RoomController<S>;
  private wasOver = false;
  // Identity verification in progress per connection: messages that arrive
  // before the Supabase check finishes wait for it, instead of being
  // dropped as "no identity".
  private pendingAuth = new Map<string, Promise<string | null>>();
  private graceTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(readonly room: RoomPort) {
    this.controller = this.createController({
      onChange: (state) => this.handleChange(state),
      onKick: (playerId) => this.closeConnectionsOf(playerId),
    });
    // With nobody connected nothing happens on its own (bots don't play in an empty room).
    this.controller.setPaused(true);
  }

  // ── what each game defines ───────────────────────────────────────────────
  protected abstract createController(hooks: ControllerHooks<S>): RoomController<S>;
  /** Reactions accepted and relayed to the room. */
  protected abstract emojis(): readonly string[];
  /**
   * JSON of the "state" message that goes to the clients. `viewer` is the verified identity of whoever will
   * receive it (null = message for everyone); only matters for games with per-player secret information
   * (the hand in Uno), see `perViewer()`. The others ignore the second parameter.
   */
  protected abstract stateMessage(state: S, viewer: string | null): string;
  /**
   * true = each player receives a DIFFERENT message (their own hand, for example) instead of everyone
   * receiving the same one. The other games (everything on the table is public) leave it false.
   */
  protected perViewer(): boolean {
    return false;
  }
  /**
   * true = the room has a video call: "rtc" messages (WebRTC signaling) are relayed between those at
   * the table. Video and audio do NOT go through here, they go straight from one person to the other; the server only delivers
   * "offer / answer / candidate" to the right recipient.
   */
  protected supportsCall(): boolean {
    return false;
  }
  protected abstract isLobby(state: S): boolean;
  protected abstract isGameOver(state: S): boolean;
  /** The room player with this id (null = not a player). */
  protected abstract findPlayer(state: S, id: string): { connected: boolean } | undefined;
  /** After restoring from storage: no human is connected yet. */
  protected abstract markHumansDisconnected(state: S): S;
  /** Prefix of the room_id in the history, which separates the games in the same table (e.g. "LUDO:"). */
  protected abstract historyPrefix(): string;
  protected abstract historyRow(state: S): { winner_name: string; players_summary: unknown } | null;

  protected get env(): GameRoomEnv {
    return this.room.env as unknown as GameRoomEnv;
  }

  async onStart() {
    const saved = await this.room.storage.get<S>(STATE_KEY);
    if (!saved) return;
    // Connections don't survive a restart: every human starts disconnected
    // and goes back to "connected" when they resend the join.
    this.controller.state = this.markHumansDisconnected(saved);
    this.wasOver = this.isGameOver(saved);
  }

  // ── Connection lifecycle ─────────────────────────────────────────────────

  async onConnect(connection: Conn, ctx: ConnContext) {
    const url = new URL(ctx.request.url);
    const auth = this.verify(url.searchParams.get("token"), url.searchParams.get("playerId"));
    this.pendingAuth.set(
      connection.id,
      auth.then((r) => ("username" in r ? r.username : null))
    );
    const result = await auth;
    if ("error" in result) {
      if (result.error === "unavailable") {
        connection.close(AUTH_UNAVAILABLE_CLOSE_CODE, "auth_unavailable");
        // Supabase may be a paused project: ask for a restore (no-op without the access token; throttled).
        void wakeSupabase(this.env).catch(() => {});
      } else connection.close(UNAUTHORIZED_CLOSE_CODE, "unauthorized");
      return;
    }
    connection.setState({ username: result.username } satisfies ConnState);
    connection.send(this.stateMessage(this.controller.state, result.username));
  }

  // Verifies the Supabase token against its own auth API (avoids storing the
  // JWT secret here) and confirms that the claimed playerId is the token's owner.
  // "invalid" = Supabase answered and the token is not valid; "unavailable" = it
  // wasn't possible to talk to Supabase (the client shows a different warning).
  private async verify(token: string | null, claimedName: string | null): Promise<AuthResult> {
    if (!token || !claimedName) return { error: "invalid" };
    const { SUPABASE_URL, SUPABASE_ANON_KEY } = this.env;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY },
        signal: controller.signal,
      });
      if (res.status >= 500) return { error: "unavailable" };
      if (!res.ok) return { error: "invalid" };
      const user = (await res.json()) as { user_metadata?: { username?: string } };
      const verified = user.user_metadata?.username;
      return verified && verified === claimedName ? { username: verified } : { error: "invalid" };
    } catch {
      return { error: "unavailable" };
    } finally {
      clearTimeout(timer);
    }
  }

  private async identity(connection: Conn): Promise<string | null> {
    const known = (connection.state as ConnState | null)?.username;
    if (known) return known;
    return (await this.pendingAuth.get(connection.id)) ?? null;
  }

  private hasConnection(username: string, except?: string): boolean {
    for (const c of this.room.getConnections<ConnState>()) {
      if (c.id !== except && c.state?.username === username) return true;
    }
    return false;
  }

  private anyConnection(except?: string): boolean {
    for (const c of this.room.getConnections<ConnState>()) {
      if (c.id !== except && c.state?.username) return true;
    }
    return false;
  }

  private closeConnectionsOf(username: string) {
    for (const c of this.room.getConnections<ConnState>()) {
      if (c.state?.username === username) c.close(KICKED_CLOSE_CODE, "kicked");
    }
  }

  private dropped(connection: Conn) {
    this.pendingAuth.delete(connection.id);
    const username = (connection.state as ConnState | null)?.username;
    if (!username) return;
    // Another tab/device of the same player still connected: nothing changes.
    if (this.hasConnection(username, connection.id)) return;

    const state = this.controller.state;
    if (this.isLobby(state)) {
      if (this.findPlayer(state, username)) {
        this.controller.setConnected(username, false);
        this.graceTimers.set(
          username,
          setTimeout(() => {
            this.graceTimers.delete(username);
            const cur = this.controller.state;
            const p = this.findPlayer(cur, username);
            if (p && !p.connected && this.isLobby(cur)) this.controller.leave(username);
          }, LOBBY_GRACE_MS)
        );
      }
    } else {
      this.controller.setConnected(username, false);
    }
    if (!this.anyConnection(connection.id)) this.controller.setPaused(true);
  }

  onClose(connection: Conn) {
    this.dropped(connection);
  }

  onError(connection: Conn) {
    this.dropped(connection);
  }

  // ── Messages ─────────────────────────────────────────────────────────────

  async onMessage(raw: string | ArrayBuffer | ArrayBufferView, sender: Conn) {
    if (typeof raw !== "string") return;
    let message: { type?: unknown; [k: string]: unknown };
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    if (!message || typeof message.type !== "string") return;

    const username = await this.identity(sender);
    if (!username) return;

    if (message.type === "emoji") {
      if (typeof message.emoji !== "string" || !this.emojis().includes(message.emoji)) return;
      this.room.broadcast(JSON.stringify({ type: "emoji", emoji: message.emoji, fromPlayerId: username }), [sender.id]);
      return;
    }

    if (message.type === "rtc") {
      this.relayCall(username, message);
      return;
    }

    if (message.type === "join") {
      // The name comes from the verified identity, never from what the client says.
      const avatar =
        typeof message.avatarUrl === "string" && message.avatarUrl.length <= MAX_AVATAR_URL_LENGTH ? message.avatarUrl : null;
      message = { type: "join", name: username, avatarUrl: avatar };
      const grace = this.graceTimers.get(username);
      if (grace) {
        clearTimeout(grace);
        this.graceTimers.delete(username);
      }
      // Any live connection (player or spectator) wakes the room, even if the
      // join itself is refused (room full / game in progress).
      this.controller.setPaused(false);
    }

    const result = this.controller.dispatch(username, message as never);
    if (!result.ok) sender.send(JSON.stringify({ type: "error", error: result.error }));
  }

  // ── Video call (signaling) ───────────────────────────────────────────────

  /**
   * Delivers a signaling message from `from` to `message.to`. Rules: the room must have a video call, both
   * must be at the table (whoever only watches doesn't join the call), the sender is the verified identity
   * (never what the client says) and only the known signal types pass, with a reasonable SDP size.
   */
  private relayCall(from: string, message: { [k: string]: unknown }) {
    if (!this.supportsCall()) return;
    const to = message.to;
    const signal = message.signal as { kind?: unknown } | null;
    if (typeof to !== "string" || to === from) return;
    if (!signal || typeof signal !== "object" || typeof signal.kind !== "string" || !RTC_SIGNAL_KINDS.has(signal.kind)) return;
    const state = this.controller.state;
    if (!this.findPlayer(state, from) || !this.findPlayer(state, to)) return;
    const payload = JSON.stringify({ type: "rtc", from, signal });
    if (payload.length > MAX_RTC_PAYLOAD) return;
    for (const c of this.room.getConnections<ConnState>()) {
      if (c.state?.username === to) c.send(payload);
    }
  }

  // ── State ────────────────────────────────────────────────────────────────

  private handleChange(state: S) {
    if (this.perViewer()) {
      // Each one receives THEIR view. A connection that hasn't finished authenticating is left out: its onConnect sends the state.
      for (const c of this.room.getConnections<ConnState>()) {
        const who = c.state?.username;
        if (who) c.send(this.stateMessage(state, who));
      }
    } else {
      this.room.broadcast(this.stateMessage(state, null));
    }
    void this.room.storage.put(STATE_KEY, state);
    const over = this.isGameOver(state);
    if (over && !this.wasOver) void this.saveMatchHistory(state);
    this.wasOver = over;
  }

  private async saveMatchHistory(state: S) {
    const row = this.historyRow(state);
    if (!row) return;
    try {
      await fetch(`${this.env.SUPABASE_URL}/rest/v1/match_history`, {
        method: "POST",
        // The server-only key: the public key can't insert into match_history (party/supabaseAdmin.ts).
        headers: { ...serverWriteHeaders(this.env), "Content-Type": "application/json", Prefer: "return=minimal" },
        // The room_id prefix is what separates the games in the history (same table, no new column).
        body: JSON.stringify({ room_id: `${this.historyPrefix()}${this.room.id}`, ...row }),
      });
    } catch {
      // history is best-effort, it must not block the game
    }
  }
}
