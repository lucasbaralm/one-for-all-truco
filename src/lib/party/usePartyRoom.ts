"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { usePartySocket } from "partysocket/react";
import { GAMES, gameOfParty, isGame, roomPath } from "@/lib/games";
import type { MoveFailedMessage, RoomMovedMessage } from "@/lib/party-codes";
import { supabase } from "@/lib/supabase/client";
import { partyHost } from "@/lib/services";
import { moveNotice } from "./moveNotice";
import { JOIN_ANSWER_MS, JOIN_RETRIES, RoomStatus, freeSeatKey, joinWasLost, statusAfterClose, statusAfterOpen } from "./roomRules";

export type { RoomStatus };

// Connection to a room server (PartyServer) of a game with rooms: handles everything
// that is the same between Ludo and Dobble: Supabase token in the URL, "join" on open
// (and on reconnect), what each close code means, asking for a lobby seat that freed up
// and following the group to another game. What belongs to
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
  const router = useRouter();
  const [status, setStatus] = useState<RoomStatus>("connecting");
  // Which free seat was already asked for (freeSeatKey), and whether the next state only answers the join just sent.
  const seatAsked = useRef<string | null>(null);
  const justOpened = useRef(false);
  /** Leaving for good, or already on the way to another room: nothing asks for a seat again. */
  const leaving = useRef(false);
  /** What came back since the last join: a request that gets no answer at all is made again on a new connection. */
  const answer = useRef<{ state: object | null; refused: boolean }>({ state: null, refused: false });
  const answerTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lostJoins = useRef(0);
  useEffect(() => () => clearTimeout(answerTimer.current), []);
  const userRef = useRef(user);
  const handlerRef = useRef(onMessage);
  useEffect(() => {
    userRef.current = user;
    handlerRef.current = onMessage;
  }, [user, onMessage]);

  const maxSeats = GAMES[gameOfParty(party) ?? "fodinha"].max;
  const join = () => {
    socket.send(JSON.stringify({ type: "join", name: userRef.current.name, avatarUrl: userRef.current.avatarUrl }));
    answer.current.refused = false;
    clearTimeout(answerTimer.current);
    answerTimer.current = setTimeout(() => {
      const { state, refused } = answer.current;
      if (leaving.current || !joinWasLost(state, userRef.current.name, maxSeats, refused)) {
        lostJoins.current = 0;
        return;
      }
      if (++lostJoins.current > JOIN_RETRIES) return;
      console.warn("room: the request for a seat got no answer, connecting again");
      socket.reconnect();
    }, JOIN_ANSWER_MS);
  };

  /** The host changed the game: the whole group is in another room now, go after it (the old one leaves the history). */
  const follow = (message: RoomMovedMessage) => {
    if (leaving.current) return;
    if (!isGame(message.game)) {
      moveNotice.show({ kind: "failed", error: "unknown_game" });
      return;
    }
    leaving.current = true;
    moveNotice.show({ kind: "moved", game: message.game, by: message.by, mine: message.by === userRef.current.name });
    router.replace(roomPath(message.game, message.room));
  };

  /** A seat freed up in the lobby and I am only watching: ask for it, once per change of who is seated. */
  const askForFreeSeat = (state: object) => {
    const key = freeSeatKey(state, userRef.current.name, maxSeats);
    const first = justOpened.current;
    justOpened.current = false;
    if (key === null || leaving.current || key === seatAsked.current) return;
    seatAsked.current = key;
    if (!first) join();
  };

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
      leaving.current = false;
      seatAsked.current = null;
      justOpened.current = true;
      answer.current.state = null;
      join();
    },
    onClose: (event) => {
      clearTimeout(answerTimer.current);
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
      if (message.type === "moved") {
        follow(message as unknown as RoomMovedMessage);
        return;
      }
      if (message.type === "move_failed") {
        moveNotice.show({ kind: "failed", error: (message as unknown as MoveFailedMessage).error });
        return;
      }
      if (message.type === "error") answer.current.refused = true;
      if (message.type === "state") {
        setStatus("open");
        answer.current.state = (message as unknown as { state: object }).state;
        askForFreeSeat(answer.current.state);
      }
      handlerRef.current(message, (m) => socket.send(JSON.stringify(m)));
    },
  });

  // A page the browser keeps in its back/forward cache (the player followed a link or typed another address in the same
  // tab) is frozen with its socket still OPEN: the room would keep the player "connected" (no "dropped" notice, no
  // walkover for the others) until the browser throws the page away, which can take minutes. Close it on the way out,
  // and reconnect (which joins again) if the page comes back with the Back button.
  useEffect(() => {
    let closedForCache = false;
    const onHide = (e: PageTransitionEvent) => {
      // A socket that was closed on purpose (kicked, refused login) stays closed.
      if (!e.persisted || socket.readyState === socket.CLOSED) return;
      closedForCache = true;
      socket.close();
    };
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted || !closedForCache) return;
      closedForCache = false;
      socket.reconnect();
    };
    window.addEventListener("pagehide", onHide);
    window.addEventListener("pageshow", onShow);
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("pageshow", onShow);
    };
  }, [socket]);

  const send = useCallback(
    (message: object) => {
      if ((message as { type?: string }).type === "leave") leaving.current = true;
      socket.send(JSON.stringify(message));
    },
    [socket]
  );
  return { status, send };
}
