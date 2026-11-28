"use client";

import { useCallback, useRef, useState } from "react";
import { useEventFeed } from "@/components/feed/EventFeed";
import type { ForcaView } from "@/lib/forca/engine";
import { diffForca } from "@/lib/forca/feed";
import type { ForcaClientMessage, ForcaServerMessage } from "@/lib/forca/protocol";
import { FloatingEmoji, PartyUser, RoomStatus, useFloatingEmojis, usePartyRoom } from "@/lib/party/usePartyRoom";

// Forca session: MY view of the room (the whole word only shows for the chooser), who
// I am and how to send actions, all through the room server (party/forca.ts). The history is built
// here, on every message that arrives (and not in a screen effect): two plays in a row, before the
// screen redraws, must not leave lines behind.

export interface ForcaSession {
  view: ForcaView | null;
  me: string;
  status: RoomStatus;
  send: (message: ForcaClientMessage) => void;
  /** Code of the last error returned by the server. */
  error: string | null;
  clearError: () => void;
  emojis: FloatingEmoji[];
  sendEmoji: (emoji: string) => void;
  /** Lines of the game history. */
  feed: ReturnType<typeof useEventFeed>["entries"];
  /** Rematch: goes back to the room lobby. */
  playAgain: () => void;
  /** Estimate of the server clock now (the turn time is measured on it). */
  serverNow: () => number;
}

export function useForcaSession(roomId: string, user: PartyUser): ForcaSession {
  const [view, setView] = useState<ForcaView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { emojis, push: pushEmoji } = useFloatingEmojis();
  const { entries, push: pushFeed, reset: resetFeed } = useEventFeed();
  const lastView = useRef<ForcaView | null>(null);
  // Difference between the server clock and this device's, measured on every state received.
  const clockOffset = useRef(0);

  const { status, send } = usePartyRoom<ForcaServerMessage>({
    party: "forca",
    room: roomId,
    user,
    onMessage: (message) => {
      if (message.type === "state") {
        const v = message.state;
        clockOffset.current = message.now - Date.now();
        const d = diffForca(lastView.current, v, { me: user.name });
        lastView.current = v;
        if (d.reset) resetFeed(d.items);
        else pushFeed(d.items);
        setView(v);
      } else if (message.type === "error") setError(message.error);
      else if (message.type === "emoji") pushEmoji(message.emoji, message.fromPlayerId);
    },
  });

  const sendMessage = send as (message: ForcaClientMessage) => void;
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
    feed: entries,
    playAgain: () => sendMessage({ type: "rematch" }),
    serverNow,
  };
}
