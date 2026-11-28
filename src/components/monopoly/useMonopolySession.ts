"use client";

import { useRef, useState } from "react";
import { useEventFeed } from "@/components/feed/EventFeed";
import type { MonoView } from "@/lib/monopoly/engine";
import { diffMono } from "@/lib/monopoly/feed";
import type { MonoClientMessage, MonoServerMessage } from "@/lib/monopoly/protocol";
import { BotsSetup, botsSetupMessages } from "@/lib/monopoly/setup";
import { isFreshRoomOf } from "@/lib/party/roomRules";
import { FloatingEmoji, PartyUser, RoomStatus, useFloatingEmojis, usePartyRoom } from "@/lib/party/usePartyRoom";
import { EDITION_UI } from "./edition-ui";
import type { EditionId } from "@/lib/monopoly/editions";

// Monopoly / Banco Imobiliário session: MY view of the room (what I can do now comes
// ready from the server, in `view.me`), who I am and how to send actions, all via the room server
// (party/monopoly.ts), including in matches against bots. The history is built here, on each
// message that arrives (and not in a screen effect): two moves in a row, before the screen redraws,
// cannot leave lines behind.

export interface MonopolySession {
  edition: EditionId;
  view: MonoView | null;
  me: string;
  status: RoomStatus;
  send: (message: MonoClientMessage) => void;
  /** Code of the last error returned by the server. */
  error: string | null;
  clearError: () => void;
  emojis: FloatingEmoji[];
  sendEmoji: (emoji: string) => void;
  /** Lines of the match history. */
  feed: ReturnType<typeof useEventFeed>["entries"];
  /** Rematch: goes back to the room lobby (and, against bots, already starts another match). */
  playAgain: () => void;
}

/** Only me as a real person in the room (the rest are bots). */
export function isSoloVsBots(view: MonoView | null, me: string): boolean {
  if (!view) return false;
  const humans = view.players.filter((p) => !p.bot);
  return humans.length === 1 && humans[0].id === me && view.players.length > 1;
}

export function useMonopolySession(edition: EditionId, roomId: string, user: PartyUser, setup?: BotsSetup): MonopolySession {
  const [view, setView] = useState<MonoView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { emojis, push: pushEmoji } = useFloatingEmojis();
  const { entries, push: pushFeed, reset: resetFeed } = useEventFeed();
  const lastView = useRef<MonoView | null>(null);
  // Ref (not state): two "state" messages in a row must not set up the match twice.
  const setupDone = useRef(false);

  const { status, send } = usePartyRoom<MonoServerMessage>({
    party: EDITION_UI[edition].party,
    room: roomId,
    user,
    onMessage: (message, reply) => {
      if (message.type === "state") {
        const v = message.state;
        const d = diffMono(lastView.current, v, { me: user.name });
        lastView.current = v;
        if (d.reset) resetFeed(d.items);
        else pushFeed(d.items);
        setView(v);
        // Newly created "against bots" room: the owner sets up the match a single time.
        if (setup && !setupDone.current && isFreshRoomOf(v, user.name)) {
          setupDone.current = true;
          for (const m of botsSetupMessages(setup)) reply(m);
        }
      } else if (message.type === "error") setError(message.error);
      else if (message.type === "emoji") pushEmoji(message.emoji, message.fromPlayerId);
    },
  });

  const sendMessage = send as (message: MonoClientMessage) => void;

  return {
    edition,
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
