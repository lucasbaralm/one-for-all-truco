"use client";

import { useCallback, useRef, useState } from "react";
import type { DobbleView } from "@/lib/dobble/engine";
import type { DobbleClientMessage, DobbleServerMessage } from "@/lib/dobble/protocol";
import { BotsSetup, botsSetupMessages } from "@/lib/dobble/setup";
import { isFreshRoomOf } from "@/lib/party/roomRules";
import { FloatingEmoji, PartyUser, RoomStatus, useFloatingEmojis, usePartyRoom } from "@/lib/party/usePartyRoom";

// Dobble session: the room's public state (what is face up), who I
// am and how to send actions, all through the room server (party/dobble.ts), including
// in matches against bots.

export interface DobbleSession {
  view: DobbleView | null;
  me: string;
  status: RoomStatus;
  send: (message: DobbleClientMessage) => void;
  /** Code of the last error returned by the server. */
  error: string | null;
  clearError: () => void;
  emojis: FloatingEmoji[];
  sendEmoji: (emoji: string) => void;
  /** Rematch: back to the room's lobby (and, against bots, already starts another match). */
  playAgain: () => void;
  /** Estimate of the server clock right now (lockouts are measured on it). */
  serverNow: () => number;
}

/** Only me as a real person in the room (the rest are bots). */
export function isSoloVsBots(view: DobbleView | null, me: string): boolean {
  if (!view) return false;
  const humans = view.players.filter((p) => !p.bot);
  return humans.length === 1 && humans[0].id === me && view.players.length > 1;
}

export function useDobbleSession(roomId: string, user: PartyUser, setup?: BotsSetup): DobbleSession {
  const [view, setView] = useState<DobbleView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { emojis, push: pushEmoji } = useFloatingEmojis();
  // Difference between the server clock and this device's, measured on every state received.
  const clockOffset = useRef(0);
  // Ref (not state): two "state" messages in a row cannot set up the match twice.
  const setupDone = useRef(false);

  const { status, send } = usePartyRoom<DobbleServerMessage>({
    party: "dobble",
    room: roomId,
    user,
    onMessage: (message, reply) => {
      if (message.type === "state") {
        const v = message.state;
        clockOffset.current = message.now - Date.now();
        setView(v);
        // A freshly created "against bots" room: the owner sets up the match exactly once.
        if (setup && !setupDone.current && isFreshRoomOf(v, user.name)) {
          setupDone.current = true;
          for (const m of botsSetupMessages(setup)) reply(m);
        }
      } else if (message.type === "error") setError(message.error);
      else if (message.type === "emoji") pushEmoji(message.emoji, message.fromPlayerId);
    },
  });

  const sendMessage = send as (message: DobbleClientMessage) => void;
  const serverNow = useCallback(() => Date.now() + clockOffset.current, []);

  return {
    view,
    me: user.name,
    status,
    send: sendMessage,
    error,
    clearError: () => setError(null),
    emojis,
    sendEmoji: (emoji) => {
      pushEmoji(emoji, user.name);
      sendMessage({ type: "emoji", emoji });
    },
    playAgain: () => {
      sendMessage({ type: "rematch" });
      if (isSoloVsBots(view, user.name)) sendMessage({ type: "start" });
    },
    serverNow,
  };
}
