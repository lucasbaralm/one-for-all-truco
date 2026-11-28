"use client";

import { useRef, useState } from "react";
import { LudoState } from "@/lib/ludo/engine";
import { LudoClientMessage, LudoServerMessage } from "@/lib/ludo/protocol";
import { BotsSetup, botsSetupMessages } from "@/lib/ludo/setup";
import { isFreshRoomOf } from "@/lib/party/roomRules";
import { FloatingEmoji, PartyUser, RoomStatus, useFloatingEmojis, usePartyRoom } from "@/lib/party/usePartyRoom";

export type { FloatingEmoji };

// A Ludo "session" is everything the screen needs: the room state, who I
// am and how to send actions. Every match, "me against bots" included, runs on the
// room server (party/ludo.ts): the server rolls the die and plays for the bots, and if
// the game server is down the room simply does not connect (the screen warns).

export interface LudoSession {
  state: LudoState | null;
  me: string;
  status: RoomStatus;
  send: (message: LudoClientMessage) => void;
  /** Code of the last error returned by the server. */
  error: string | null;
  clearError: () => void;
  emojis: FloatingEmoji[];
  sendEmoji: (emoji: string) => void;
  /** Rematch: back to the room's lobby (and, against bots, already starts another match). */
  playAgain: () => void;
}

export type LudoUser = PartyUser;

/** Only me as a real person in the room (the rest are bots): it is a "against bots" match. */
export function isSoloVsBots(state: LudoState | null, me: string): boolean {
  if (!state) return false;
  const humans = state.players.filter((p) => !p.bot);
  return humans.length === 1 && humans[0].id === me && state.players.length > 1;
}

export function useRemoteLudoSession(roomId: string, user: LudoUser, setup?: BotsSetup): LudoSession {
  const [state, setState] = useState<LudoState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { emojis, push: pushEmoji } = useFloatingEmojis();
  // Ref (not state): two "state" messages in a row, before rendering again, must not set up the match twice.
  const setupDone = useRef(false);

  const { status, send } = usePartyRoom<LudoServerMessage>({
    party: "ludo",
    room: roomId,
    user,
    onMessage: (message, reply) => {
      if (message.type === "state") {
        const s = message.state;
        setState(s);
        // A freshly created "against bots" room: the owner sets up the match exactly once
        // (color, bots and start). After a rematch (gameNumber > 0) or
        // on a reload (the match is already running) this does not repeat.
        if (setup && !setupDone.current && isFreshRoomOf(s, user.name)) {
          setupDone.current = true;
          for (const m of botsSetupMessages(setup)) reply(m);
        }
      } else if (message.type === "error") setError(message.error);
      else if (message.type === "emoji") pushEmoji(message.emoji, message.fromPlayerId);
    },
  });

  return {
    state,
    me: user.name,
    status,
    send: send as (message: LudoClientMessage) => void,
    error,
    clearError: () => setError(null),
    emojis,
    sendEmoji: (emoji) => {
      pushEmoji(emoji, user.name); // optimistic: shows up for me right away
      send({ type: "emoji", emoji } satisfies LudoClientMessage);
    },
    playAgain: () => {
      send({ type: "rematch" } satisfies LudoClientMessage);
      // Only me and bots: there is nobody to wait for in the lobby, it starts again right away.
      if (isSoloVsBots(state, user.name)) send({ type: "start" } satisfies LudoClientMessage);
    },
  };
}
