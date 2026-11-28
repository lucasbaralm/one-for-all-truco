"use client";

import { useCallback, useRef, useState } from "react";
import { useEventFeed } from "@/components/feed/EventFeed";
import { parseRtcMessage } from "@/lib/call/signaling";
import type { CallSignal } from "@/lib/call/signaling";
import type { MimicaView } from "@/lib/mimica/engine";
import { diffMimica } from "@/lib/mimica/feed";
import type { MimicaClientMessage, MimicaServerMessage } from "@/lib/mimica/protocol";
import { FloatingEmoji, PartyUser, RoomStatus, useFloatingEmojis, usePartyRoom } from "@/lib/party/usePartyRoom";

// Mímica session: MY view of the room (the card and the song only show to whoever does the mime), who
// I am and how to send actions, all via the room server (party/mimica.ts). The history is built here, on
// each message that arrives (and not in a screen effect): two moves in a row, before the screen redraws,
// must not leave lines behind. The videocall signaling goes through the same WebSocket: the call
// hook (useCall) subscribes to `subscribeSignals` and sends through `sendSignal`.

type Listener = (from: string, signal: CallSignal) => void;

export interface MimicaSession {
  view: MimicaView | null;
  me: string;
  status: RoomStatus;
  send: (message: MimicaClientMessage) => void;
  /** Code of the last error returned by the server. */
  error: string | null;
  clearError: () => void;
  emojis: FloatingEmoji[];
  sendEmoji: (emoji: string) => void;
  /** Lines of the match history. */
  feed: ReturnType<typeof useEventFeed>["entries"];
  /** Rematch: goes back to the lobby of the room. */
  playAgain: () => void;
  /** Estimate of the server clock right now (deadlines are measured against it). */
  serverNow: () => number;
  /** Videocall: sends a signal to a person at the table. */
  sendSignal: (to: string, signal: CallSignal) => void;
  /** Videocall: listens for incoming signals (returns how to stop listening). */
  subscribeSignals: (listener: Listener) => () => void;
}

export function useMimicaSession(roomId: string, user: PartyUser): MimicaSession {
  const [view, setView] = useState<MimicaView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { emojis, push: pushEmoji } = useFloatingEmojis();
  const { entries, push: pushFeed, reset: resetFeed } = useEventFeed();
  const lastView = useRef<MimicaView | null>(null);
  // Difference between the server clock and this device's, measured on every state received.
  const clockOffset = useRef(0);
  const listeners = useRef(new Set<Listener>());

  const { status, send } = usePartyRoom<MimicaServerMessage>({
    party: "mimica",
    room: roomId,
    user,
    onMessage: (message) => {
      if (message.type === "state") {
        const v = message.state;
        clockOffset.current = message.now - Date.now();
        const d = diffMimica(lastView.current, v, { me: user.name });
        lastView.current = v;
        if (d.reset) resetFeed(d.items);
        else pushFeed(d.items);
        setView(v);
      } else if (message.type === "error") setError(message.error);
      else if (message.type === "emoji") pushEmoji(message.emoji, message.fromPlayerId);
      else if (message.type === "rtc") {
        const rtc = parseRtcMessage(message);
        if (rtc) for (const listener of listeners.current) listener(rtc.from, rtc.signal);
      }
    },
  });

  const sendMessage = send as (message: MimicaClientMessage) => void;
  const serverNow = useCallback(() => Date.now() + clockOffset.current, []);
  const sendSignal = useCallback((to: string, signal: CallSignal) => sendMessage({ type: "rtc", to, signal }), [sendMessage]);
  const subscribeSignals = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => void listeners.current.delete(listener);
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
    sendSignal,
    subscribeSignals,
  };
}
