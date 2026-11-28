"use client";

import { useCallback, useRef, useState } from "react";
import { useEventFeed } from "@/components/feed/EventFeed";
import type { AdedonhaView } from "@/lib/adedonha/engine";
import { diffAdedonha } from "@/lib/adedonha/feed";
import type { AdedonhaClientMessage, AdedonhaServerMessage } from "@/lib/adedonha/protocol";
import { FloatingEmoji, PartyUser, RoomStatus, useFloatingEmojis, usePartyRoom } from "@/lib/party/usePartyRoom";

// Adedonha session: MY view of the room (while writing, only my own answers come), who I am and how
// to send actions, all through the room server (party/adedonha.ts). The history is built here, on
// every message that arrives (not in a screen effect): two quick changes before the screen redraws
// can't leave lines behind.

export interface AdedonhaSession {
  view: AdedonhaView | null;
  me: string;
  status: RoomStatus;
  send: (message: AdedonhaClientMessage) => void;
  /** Code of the last error the server sent back. */
  error: string | null;
  clearError: () => void;
  emojis: FloatingEmoji[];
  sendEmoji: (emoji: string) => void;
  /** History lines of the match. */
  feed: ReturnType<typeof useEventFeed>["entries"];
  /** Rematch: back to the room's lobby. */
  playAgain: () => void;
  /** Estimate of the server clock right now (the countdowns are measured on it). */
  serverNow: () => number;
}

export function useAdedonhaSession(roomId: string, user: PartyUser): AdedonhaSession {
  const [view, setView] = useState<AdedonhaView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { emojis, push: pushEmoji } = useFloatingEmojis();
  const { entries, push: pushFeed, reset: resetFeed } = useEventFeed();
  const lastView = useRef<AdedonhaView | null>(null);
  // Difference between the server clock and this device's, measured on every state received.
  const clockOffset = useRef(0);

  const { status, send } = usePartyRoom<AdedonhaServerMessage>({
    party: "adedonha",
    room: roomId,
    user,
    onMessage: (message) => {
      if (message.type === "state") {
        const v = message.state;
        clockOffset.current = message.now - Date.now();
        const d = diffAdedonha(lastView.current, v, { me: user.name });
        lastView.current = v;
        if (d.reset) resetFeed(d.items);
        else pushFeed(d.items);
        setView(v);
      } else if (message.type === "error") setError(message.error);
      else if (message.type === "emoji") pushEmoji(message.emoji, message.fromPlayerId);
    },
  });

  const sendMessage = send as (message: AdedonhaClientMessage) => void;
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
