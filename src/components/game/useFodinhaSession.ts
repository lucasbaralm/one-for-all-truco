"use client";

import { useCallback, useRef, useState } from "react";
import type { FodinhaLobby } from "@/lib/game/lobby";
import type { ClientMessage, ServerMessage } from "@/lib/game/party-protocol";
import { PartyUser, RoomStatus, usePartyRoom } from "@/lib/party/usePartyRoom";

// Fodinha session: the waiting room (who is here, in which seat, who is the host) and the messages of the match, all on
// one connection to the room server (party/server.ts, the Worker's "Main" binding). The match itself is kept by
// GameBoard, which predicts its own moves: it subscribes here and first gets the last state that arrived.

export interface FodinhaSession {
  me: string;
  status: RoomStatus;
  /** null = not connected yet. */
  lobby: FodinhaLobby | null;
  /** "lobby" while nobody started a match. */
  phase: string;
  send: (message: ClientMessage) => void;
  subscribe: (listener: (message: ServerMessage) => void) => () => void;
}

/** Test Mode: me against 3 robots. The room server plays for every id that starts with "bot:". */
const BOTS = ["Robô 1", "Robô 2", "Robô 3"].map((name, i) => ({ id: `bot:${i + 1}`, name, avatarUrl: null }));

export function useFodinhaSession(roomId: string, user: PartyUser, testMode: boolean): FodinhaSession {
  const [lobby, setLobby] = useState<FodinhaLobby | null>(null);
  const [phase, setPhase] = useState("lobby");
  const listeners = useRef(new Set<(message: ServerMessage) => void>());
  const lastState = useRef<ServerMessage | null>(null);
  const testStarted = useRef(false);

  const { status, send } = usePartyRoom<ServerMessage>({
    party: "main",
    room: roomId,
    user,
    onMessage: (message, reply) => {
      if (message.type === "lobby") {
        setLobby(message.lobby);
        // The server ignores it when the room already has a match on (a reload).
        if (testMode && !testStarted.current) {
          testStarted.current = true;
          reply({ type: "start_game", players: [{ id: user.name, name: user.name, avatarUrl: user.avatarUrl }, ...BOTS] } satisfies ClientMessage);
        }
        return;
      }
      if (message.type === "state") {
        lastState.current = message;
        setPhase(message.state.phase);
      }
      for (const listener of listeners.current) listener(message);
    },
  });

  const subscribe = useCallback((listener: (message: ServerMessage) => void) => {
    listeners.current.add(listener);
    if (lastState.current) listener(lastState.current);
    return () => void listeners.current.delete(listener);
  }, []);

  return { me: user.name, status, lobby, phase, send: send as (message: ClientMessage) => void, subscribe };
}
