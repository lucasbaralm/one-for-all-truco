"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePartySocket } from "partysocket/react";
import { supabase } from "@/lib/supabase/client";
import { partyHost } from "@/lib/services";
import { RoomStatus, statusAfterClose, statusAfterOpen } from "./roomRules";

export type { RoomStatus };

// Connection to a room server (PartyServer) of a game with rooms: handles everything
// that is the same between Ludo and Dobble: Supabase token in the URL, "join" on open
// (and on reconnect), and what each close code means. What belongs to
// each game (state, errors, reactions) is left to whoever uses the hook.

export interface FloatingEmoji {
  id: string;
  emoji: string;
  fromPlayerId: string;
}

/** Reactions that rise from the sender's photo and disappear by themselves. */
export function useFloatingEmojis() {
  const [emojis, setEmojis] = useState<FloatingEmoji[]>([]);
  const push = useCallback((emoji: string, fromPlayerId: string) => {
    const id = Math.random().toString(36).slice(2);
    setEmojis((prev) => [...prev, { id, emoji, fromPlayerId }]);
    setTimeout(() => setEmojis((prev) => prev.filter((e) => e.id !== id)), 2200);
  }, []);
  return { emojis, push };
}

export interface PartyUser {
  name: string;
  avatarUrl: string | null;
}

export function usePartyRoom<M extends { type: string }>({
  party,
  room,
  user,
  onMessage,
}: {
  party: string;
  room: string;
  user: PartyUser;
  /** Receives each server message (already as an object) and a function to reply. */
  onMessage: (message: M, send: (message: object) => void) => void;
}) {
  const [status, setStatus] = useState<RoomStatus>("connecting");
  const userRef = useRef(user);
  const handlerRef = useRef(onMessage);
  useEffect(() => {
    userRef.current = user;
    handlerRef.current = onMessage;
  }, [user, onMessage]);

  const socket = usePartySocket({
    host: partyHost(),
    party,
    room,
    query: async () => {
      const { data } = await supabase.auth.getSession();
      return { token: data.session?.access_token ?? "", playerId: userRef.current.name };
    },
    onOpen: () => {
      setStatus(statusAfterOpen);
      // Always joins on open (also on reconnect): the server decides whether it becomes a
      // player (lobby with a free seat / was already in the match) or a spectator.
      socket.send(JSON.stringify({ type: "join", name: userRef.current.name, avatarUrl: userRef.current.avatarUrl }));
    },
    onClose: (event) => {
      const { status: next, stopRetrying } = statusAfterClose(event.code);
      setStatus(next);
      if (stopRetrying) socket.close();
    },
    onMessage: (event) => {
      let message: M;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.type === "state") setStatus("open");
      handlerRef.current(message, (m) => socket.send(JSON.stringify(m)));
    },
  });

  const send = useCallback((message: object) => socket.send(JSON.stringify(message)), [socket]);
  return { status, send };
}
