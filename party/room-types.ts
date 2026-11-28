// What the room servers (GameRoom, Fodinha) need from whoever hosts them, and only that.
// They don't import the WebSocket framework: `worker/adapter.ts` plugs these interfaces
// into PartyServer (Cloudflare Durable Objects), and `party/test-utils.ts` plugs them into a
// fake room. That is how the PartyKit → PartyServer switch touched no game
// rule nor the servers' integration tests.

/** A WebSocket connection. `state` holds whatever the server decides (here: the verified user). */
export interface Conn<S = unknown> {
  readonly id: string;
  readonly state: S | null;
  setState(state: S): unknown;
  send(message: string): void;
  close(code?: number, reason?: string): void;
}

/** Context of the connection that just opened (only the upgrade URL matters: token and playerId go in it). */
export interface ConnContext {
  request: { url: string };
}

export interface RoomStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
}

/** The "room" as seen by the game server. */
export interface RoomPort {
  /** Room name (the code that is in the URL). */
  readonly id: string;
  /** Environment variables (SUPABASE_URL, SUPABASE_ANON_KEY, *_SPEED). */
  readonly env: Record<string, unknown>;
  readonly storage: RoomStorage;
  /** Sends to all connections, except those in `without` (connection ids). */
  broadcast(message: string, without?: string[]): void;
  getConnections<S = unknown>(): Iterable<Conn<S>>;
}

/** The lifecycle the framework calls. */
export interface RoomHandler {
  onStart?(): void | Promise<void>;
  onConnect?(connection: Conn, ctx: ConnContext): void | Promise<void>;
  onMessage?(message: string | ArrayBuffer | ArrayBufferView, sender: Conn): void | Promise<void>;
  onClose?(connection: Conn): void;
  onError?(connection: Conn): void;
  /** A plain HTTP request to the room (not a WebSocket): e.g. "does this room have a game?". Without it: 404. */
  onRequest?(request: Request): Response | Promise<Response>;
}

/** How a room's server is built. */
export type RoomFactory = new (room: RoomPort) => RoomHandler;
