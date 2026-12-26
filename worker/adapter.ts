import { Server, type Connection, type ConnectionContext, type WSMessage, getServerByName } from "partyserver";
import type { TravelGroup } from "../party/room-link";
import type { Conn, RoomFactory, RoomHandler, RoomPort } from "../party/room-types";
import { GAMES, type Game } from "../src/lib/games";
import { roomKey } from "../src/lib/rooms";
import { directoryOf } from "./directory";

// Plugs a room server (GameRoom, FodinhaRoom: party/*.ts, which only know the interfaces of
// party/room-types.ts) into a PartyServer Durable Object. It is the ONLY place in the project that
// knows PartyServer; switching framework again means replacing this file.
//
// No hibernation (the default): the bots and the lobby grace period use setTimeout, which does not
// survive a hibernated Durable Object. While there are open connections it stays alive in
// memory; with nobody connected the game already pauses by itself (GameRoom.setPaused) and the state
// comes back from storage on the next onStart.

/** The room server class of each game, by its binding: "Main", "Ludo"... (the party name with a capital letter). */
function namespaceOf(env: Cloudflare.Env, game: Game): DurableObjectNamespace {
  const { party } = GAMES[game];
  return env[(party.charAt(0).toUpperCase() + party.slice(1)) as "Main"];
}

/** What a room calls on another room (Durable Object RPC: only our own Worker can, never a browser). */
type RoomRpc = { receiveGroup(group: TravelGroup): Promise<boolean> };

export function partyServer(Room: RoomFactory, game: Game) {
  return class PartyRoom extends Server<Cloudflare.Env> {
    private handler!: RoomHandler;

    async onStart() {
      const port: RoomPort = {
        id: this.name,
        game,
        env: this.env as unknown as Record<string, unknown>,
        storage: {
          get: <T>(key: string) => this.ctx.storage.get<T>(key),
          put: (key: string, value: unknown) => this.ctx.storage.put(key, value),
        },
        broadcast: (message, without) => this.broadcast(message, without),
        getConnections: <S>() => this.getConnections() as unknown as Iterable<Conn<S>>,
        sendGroup: async (target, room, group) => {
          const other = await getServerByName(namespaceOf(this.env, target) as never, room);
          return (other as unknown as RoomRpc).receiveGroup(group);
        },
        publish: (entry) => {
          const directory = directoryOf(this.env);
          const sent = entry ? directory.report(entry) : directory.remove(roomKey({ game, room: this.name }));
          // The list is only a convenience: it must never get in the way of a match.
          this.ctx.waitUntil(sent.catch((e) => console.warn("room list:", e)));
        },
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

    /** RPC from a room of another game (RoomPort.sendGroup): keep seats for its players. */
    async receiveGroup(group: TravelGroup): Promise<boolean> {
      return (await this.handler.receiveGroup?.(group)) ?? false;
    }
  };
}
