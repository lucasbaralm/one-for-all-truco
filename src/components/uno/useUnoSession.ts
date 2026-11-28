"use client";

import { useRef, useState } from "react";
import { useEventFeed } from "@/components/feed/EventFeed";
import type { UnoView } from "@/lib/uno/engine";
import { diffUno } from "@/lib/uno/feed";
import type { UnoClientMessage, UnoServerMessage } from "@/lib/uno/protocol";
import { BotsSetup, botsSetupMessages } from "@/lib/uno/setup";
import { isFreshRoomOf } from "@/lib/party/roomRules";
import { FloatingEmoji, PartyUser, RoomStatus, useFloatingEmojis, usePartyRoom } from "@/lib/party/usePartyRoom";

// Uno session: MY view of the room (my hand, the count of the others), who
// I am and how to send actions, all through the room server (party/uno.ts), including
// in games against bots. The history is built here, on every message that arrives
// (and not in a screen effect): two plays in a row, before the screen redraws,
// must not leave lines behind.

export interface UnoSession {
  view: UnoView | null;
  me: string;
  status: RoomStatus;
  send: (message: UnoClientMessage) => void;
  /** Code of the last error returned by the server. */
  error: string | null;
  clearError: () => void;
  emojis: FloatingEmoji[];
  sendEmoji: (emoji: string) => void;
  /** Lines of the game history. */
  feed: ReturnType<typeof useEventFeed>["entries"];
  /** Rematch: goes back to the room lobby (and, against bots, starts another game right away). */
  playAgain: () => void;
}

/** Only me as a real person in the room (the rest are bots). */
export function isSoloVsBots(view: UnoView | null, me: string): boolean {
  if (!view) return false;
  const humans = view.players.filter((p) => !p.bot);
  return humans.length === 1 && humans[0].id === me && view.players.length > 1;
}

export function useUnoSession(roomId: string, user: PartyUser, setup?: BotsSetup): UnoSession {
  const [view, setView] = useState<UnoView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { emojis, push: pushEmoji } = useFloatingEmojis();
  const { entries, push: pushFeed, reset: resetFeed } = useEventFeed();
  const lastView = useRef<UnoView | null>(null);
  // Ref (not state): two "state" messages in a row must not set up the game twice.
  const setupDone = useRef(false);

  const { status, send } = usePartyRoom<UnoServerMessage>({
    party: "uno",
    room: roomId,
    user,
    onMessage: (message, reply) => {
      if (message.type === "state") {
        const v = message.state;
        const d = diffUno(lastView.current, v, { me: user.name });
        lastView.current = v;
        if (d.reset) resetFeed(d.items);
        else pushFeed(d.items);
        setView(v);
        // "Against bots" room just created: the owner sets up the game exactly once.
        if (setup && !setupDone.current && isFreshRoomOf(v, user.name)) {
          setupDone.current = true;
          for (const m of botsSetupMessages(setup)) reply(m);
        }
      } else if (message.type === "error") setError(message.error);
      else if (message.type === "emoji") pushEmoji(message.emoji, message.fromPlayerId);
    },
  });

  const sendMessage = send as (message: UnoClientMessage) => void;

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
  };
}
