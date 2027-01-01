"use client";

import { useCallback, useRef, useState } from "react";
import { useEventFeed } from "@/components/feed/EventFeed";
import type { Game } from "@/lib/games";
import { GAMES } from "@/lib/games";
import { isFreshRoomOf } from "@/lib/party/roomRules";
import { FloatingEmoji, PartyUser, RoomStatus, useFloatingEmojis, usePartyRoom } from "@/lib/party/usePartyRoom";
import { START_CLOCK, estimate, readClock } from "@/lib/roomkit/clock";
import type { FeedDiff } from "@/lib/roomkit/feed";
import type { Seat, SeatMessage } from "@/lib/roomkit/seats";

// Session of a room of any of the newer games: MY view of it, who I am and how to send actions. The history is built here,
// on every message that arrives (and not in a screen effect): two moves in a row, before the screen redraws, must not
// leave lines behind.

export interface KitView {
  phase: string;
  players: Seat[];
  hostId: string | null;
  gameNumber: number;
  eventSeq: number;
  winnerId: string | null;
}

export interface SeatSession<V extends KitView, M> {
  view: V | null;
  me: string;
  status: RoomStatus;
  send: (message: M | SeatMessage) => void;
  /** Code of the last error returned by the server. */
  error: string | null;
  clearError: () => void;
  emojis: FloatingEmoji[];
  sendEmoji: (emoji: string) => void;
  /** Lines of the match history. */
  feed: ReturnType<typeof useEventFeed>["entries"];
  /** Rematch: back to the lobby of the room (and, alone against bots, another match right away). */
  playAgain: () => void;
  /** Estimate of the server clock right now (deadlines are measured against it). */
  serverNow: () => number;
}

/** Only me as a real person in the room (the rest are bots). */
export function isSoloVsBots(view: KitView | null, me: string): boolean {
  if (!view) return false;
  const humans = view.players.filter((p) => !p.bot);
  return humans.length === 1 && humans[0].id === me && view.players.length > 1;
}

interface Options<V, M> {
  game: Game;
  roomId: string;
  user: PartyUser;
  diff: (prev: V | null, next: V, me: string) => FeedDiff;
  /** "Against bots" room: what the owner sends, exactly once, when the room is brand new. */
  setup?: (M | SeatMessage)[];
  /** Messages that only this game has (anything but state, emoji and error). */
  onOther?: (message: { type: string }) => void;
}

type Incoming<V> = { type: "state"; state: V; now: number } | { type: "emoji"; emoji: string; fromPlayerId: string } | { type: "error"; error: string };

export function useSeatSession<V extends KitView, M extends { type: string }>({ game, roomId, user, diff, setup, onOther }: Options<V, M>): SeatSession<V, M> {
  const [view, setView] = useState<V | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { emojis, push: pushEmoji } = useFloatingEmojis();
  const { entries, push: pushFeed, reset: resetFeed } = useEventFeed();
  const lastView = useRef<V | null>(null);
  // Ref (not state): two "state" messages in a row must not set up the match twice.
  const setupDone = useRef(false);
  const clock = useRef(START_CLOCK);

  const { status, send } = usePartyRoom<Incoming<V>>({
    party: GAMES[game].party,
    room: roomId,
    user,
    onMessage: (message, reply) => {
      if (message.type === "state") {
        const v = message.state;
        clock.current = readClock(clock.current, message.now, Date.now());
        // An error of the waiting room must not wait to appear in the match.
        if (lastView.current && lastView.current.phase !== v.phase) setError(null);
        const d = diff(lastView.current, v, user.name);
        lastView.current = v;
        if (d.reset) resetFeed(d.items);
        else pushFeed(d.items);
        setView(v);
        if (setup && !setupDone.current && isFreshRoomOf(v, user.name)) {
          setupDone.current = true;
          for (const m of setup) reply(m);
        }
      } else if (message.type === "error") setError(message.error);
      else if (message.type === "emoji") pushEmoji(message.emoji, message.fromPlayerId);
      else onOther?.(message);
    },
  });

  const sendMessage = send as (message: M | SeatMessage) => void;
  const serverNow = useCallback(() => estimate(clock.current, Date.now()), []);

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
    playAgain: () => {
      sendMessage({ type: "rematch" });
      if (isSoloVsBots(view, user.name)) sendMessage({ type: "start" });
    },
    serverNow,
  };
}
