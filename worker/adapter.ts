import { Server, type Connection, type ConnectionContext, type WSMessage } from "partyserver";
import type { Conn, RoomFactory, RoomHandler, RoomPort } from "../party/room-types";

// Plugs a room server (GameRoom, FodinhaRoom: party/*.ts, which only know the interfaces of
// party/room-types.ts) into a PartyServer Durable Object. It is the ONLY place in the project that
// knows PartyServer; switching framework again means replacing this file.
//
// No hibernation (the default): the bots and the lobby grace period use setTimeout, which does not
// survive a hibernated Durable Object. While there are open connections it stays alive in
// memory; with nobody connected the game already pauses by itself (GameRoom.setPaused) and the state
// comes back from storage on the next onStart.

export function partyServer(Room: RoomFactory) {
  return class PartyRoom extends Server<Cloudflare.Env> {
    private handler!: RoomHandler;

    async onStart() {
      const port: RoomPort = {
        id: this.name,
        env: this.env as unknown as Record<string, unknown>,
        storage: {
          get: <T>(key: string) => this.ctx.storage.get<T>(key),
          put: (key: string, value: unknown) => this.ctx.storage.put(key, value),
        },
        broadcast: (message, without) => this.broadcast(message, without),
        getConnections: <S>() => this.getConnections() as unknown as Iterable<Conn<S>>,
      };
      this.handler = new Room(port);
      await this.handler.onStart?.();
    }

    onConnect(connection: Connection, ctx: ConnectionContext) {
      return this.handler.onConnect?.(connection as unknown as Conn, ctx);
    }

    // PartyServer delivers (connection, message); the game server receives (message, connection).
    onMessage(connection: Connection, message: WSMessage) {
      return this.handler.onMessage?.(message, connection as unknown as Conn);
    }

    onClose(connection: Connection) {
      this.handler.onClose?.(connection as unknown as Conn);
    }

    onError(connection: Connection) {
      this.handler.onError?.(connection as unknown as Conn);
    }

    onRequest(request: Request) {
      return this.handler.onRequest?.(request) ?? new Response("Not found", { status: 404 });
    }
  };
}
