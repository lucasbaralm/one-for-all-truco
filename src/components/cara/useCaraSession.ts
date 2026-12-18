"use client";

import { useCallback, useRef, useState } from "react";
import { useEventFeed } from "@/components/feed/EventFeed";
import type { CaraView } from "@/lib/cara/engine";
import { diffCara } from "@/lib/cara/feed";
import type { CaraClientMessage, CaraServerMessage } from "@/lib/cara/protocol";
import { FloatingEmoji, PartyUser, RoomStatus, useFloatingEmojis, usePartyRoom } from "@/lib/party/usePartyRoom";

// Cara a Cara session: MY view of the room (my own secret character and flips only), who I am and how to send
// actions, all through the room server (party/cara.ts). The history is built here, on every message that arrives.

export interface CaraSession {
  view: CaraView | null;
  me: string;
  status: RoomStatus;
  send: (message: CaraClientMessage) => void;
  /** Code of the last error returned by the server. */
  error: string | null;
  clearError: () => void;
  emojis: FloatingEmoji[];
  sendEmoji: (emoji: string) => void;
  feed: ReturnType<typeof useEventFeed>["entries"];
  /** Rematch: back to the room lobby. */
  playAgain: () => void;
  /** Estimate of the server's game clock now (countdowns are measured on it). */
  serverNow: () => number;
}

export function useCaraSession(roomId: string, user: PartyUser): CaraSession {
  const [view, setView] = useState<CaraView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { emojis, push: pushEmoji } = useFloatingEmojis();
  const { entries, push: pushFeed, reset: resetFeed } = useEventFeed();
  const lastView = useRef<CaraView | null>(null);
  // The server clock runs `speed` times faster only in end to end tests, so keep the offset AND the rate:
  // two samples tell how fast it moves against this device.
  const clock = useRef<{ server: number; local: number; rate: number } | null>(null);

  const { status, send } = usePartyRoom<CaraServerMessage>({
    party: "cara",
    room: roomId,
    user,
    onMessage: (message) => {
      if (message.type === "state") {
        const v = message.state;
        const local = Date.now();
        const prev = clock.current;
        let rate = prev?.rate ?? 1;
        // Only trust the rate over a long enough gap (network jitter on short ones).
        if (prev && local - prev.local > 2000) rate = Math.max(1, Math.round((message.now - prev.server) / (local - prev.local)));
        clock.current = { server: message.now, local, rate };
        const d = diffCara(lastView.current, v, { me: user.name });
        lastView.current = v;
        if (d.reset) resetFeed(d.items);
        else pushFeed(d.items);
        setView(v);
      } else if (message.type === "error") setError(message.error);
      else if (message.type === "emoji") pushEmoji(message.emoji, message.fromPlayerId);
    },
  });

  const sendMessage = send as (message: CaraClientMessage) => void;
  const serverNow = useCallback(() => {
    const c = clock.current;
    return c ? c.server + (Date.now() - c.local) * c.rate : Date.now();
  }, []);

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
