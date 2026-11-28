"use client";

import { useRef, useState } from "react";
import { useEventFeed } from "@/components/feed/EventFeed";
import type { DominoView } from "@/lib/domino/engine";
import { diffDomino } from "@/lib/domino/feed";
import type { DominoClientMessage, DominoServerMessage } from "@/lib/domino/protocol";
import { BotsSetup, botsSetupMessages } from "@/lib/domino/setup";
import { isFreshRoomOf } from "@/lib/party/roomRules";
import { FloatingEmoji, PartyUser, RoomStatus, useFloatingEmojis, usePartyRoom } from "@/lib/party/usePartyRoom";

// Dominoes session: MY view of the room (my hand, the others' counts), who I am and how to send
// actions, all through the room server (party/domino.ts), "vs bots" matches included. The feed
// is built here, on every message that arrives (not in a screen effect): two moves in a row,
// before the screen redraws, must not leave lines behind.

export interface DominoSession {
  view: DominoView | null;
  me: string;
  status: RoomStatus;
  send: (message: DominoClientMessage) => void;
  /** Code of the last error sent back by the server. */
  error: string | null;
  clearError: () => void;
  emojis: FloatingEmoji[];
  sendEmoji: (emoji: string) => void;
  /** Lines of the match feed. */
  feed: ReturnType<typeof useEventFeed>["entries"];
  /** Rematch: back to the room's lobby (and, against bots, another match right away). */
  playAgain: () => void;
}

/** Only me as a real person in the room (the rest are bots). */
export function isSoloVsBots(view: DominoView | null, me: string): boolean {
  if (!view) return false;
  const humans = view.players.filter((p) => !p.bot);
  return humans.length === 1 && humans[0].id === me && view.players.length > 1;
}

export function useDominoSession(roomId: string, user: PartyUser, setup?: BotsSetup): DominoSession {
  const [view, setView] = useState<DominoView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { emojis, push: pushEmoji } = useFloatingEmojis();
  const { entries, push: pushFeed, reset: resetFeed } = useEventFeed();
  const lastView = useRef<DominoView | null>(null);
  // Ref (not state): two "state" messages in a row must not set the match up twice.
  const setupDone = useRef(false);

  const { status, send } = usePartyRoom<DominoServerMessage>({
    party: "domino",
    room: roomId,
    user,
    onMessage: (message, reply) => {
      if (message.type === "state") {
        const v = message.state;
        const d = diffDomino(lastView.current, v, { me: user.name });
        lastView.current = v;
        if (d.reset) resetFeed(d.items);
        else pushFeed(d.items);
        setView(v);
        // Fresh "vs bots" room: the owner sets the match up once.
        if (setup && !setupDone.current && isFreshRoomOf(v, user.name)) {
          setupDone.current = true;
          for (const m of botsSetupMessages(setup)) reply(m);
        }
      } else if (message.type === "error") setError(message.error);
      else if (message.type === "emoji") pushEmoji(message.emoji, message.fromPlayerId);
    },
  });

  const sendMessage = send as (message: DominoClientMessage) => void;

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
