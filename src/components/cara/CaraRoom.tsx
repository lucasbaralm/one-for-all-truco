"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConnectionProblem } from "@/components/ConnectionProblem";
import { RoomSwitch } from "@/components/rooms/RoomSwitch";
import type { DeckId } from "@/lib/cara/catalog";
import { useAuthUser } from "@/lib/supabase/useAuthUser";
import type { PartyUser } from "@/lib/party/usePartyRoom";
import CaraGame from "./CaraGame";
import CaraLobbyRoom from "./CaraLobbyRoom";
import { useCaraSession } from "./useCaraSession";

// After this time without connecting, the screen stops just spinning and says what is wrong.
const SLOW_CONNECT_MS = 5000;

function Connecting({ text }: { text: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center space-y-4 text-zinc-400">
      <Loader2 className="h-10 w-10 animate-spin text-rose-400" />
      <p>{text}</p>
    </div>
  );
}

function CaraOnline({ roomId, user, deck }: { roomId: string; user: PartyUser; deck?: DeckId }) {
  const router = useRouter();
  const session = useCaraSession(roomId, user);
  const [slow, setSlow] = useState(false);
  const hasState = !!session.view;
  const deckSent = useRef(false);

  useEffect(() => {
    if (hasState) return;
    const timer = setTimeout(() => setSlow(true), SLOW_CONNECT_MS);
    return () => clearTimeout(timer);
  }, [hasState]);

  // A room created from the menu with a deck already picked (?deck=anime): the host applies it once, on a fresh room.
  const { view, me, send } = session;
  useEffect(() => {
    if (!deck || deckSent.current || !view || view.phase !== "lobby" || view.hostId !== me) return;
    deckSent.current = true;
    if (view.gameNumber === 0 && view.deck !== deck) send({ type: "set_deck", deck });
  }, [deck, view, me, send]);

  const exit = () => {
    session.send({ type: "leave" });
    router.push("/lobby/cara");
  };

  if (session.status === "kicked") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <UserX className="h-12 w-12 text-red-400" />
        <p className="text-xl font-bold text-white">O host removeu você da sala.</p>
        <Button onClick={() => router.push("/lobby/cara")}>Voltar ao menu do Cara a Cara</Button>
      </div>
    );
  }
  if (!session.view) {
    if (slow || session.status === "unauthorized" || session.status === "auth_unavailable") {
      return <ConnectionProblem roomLabel={`sala ${roomId}`} status={session.status} backHref="/lobby/cara" backLabel="Voltar ao menu do Cara a Cara" />;
    }
    return <Connecting text={`Conectando à sala ${roomId}...`} />;
  }
  const withSwitch = (screen: ReactNode) => (
    <RoomSwitch game="cara" me={session.me} view={session.view} send={session.send}>
      {screen}
    </RoomSwitch>
  );
  if (session.view.phase === "lobby") return withSwitch(<CaraLobbyRoom session={session} roomId={roomId} onExit={exit} />);
  return withSwitch(<CaraGame session={session} onExit={exit} title={`Sala ${roomId}`} />);
}

export default function CaraRoom({ roomId, deck }: { roomId: string; deck?: DeckId }) {
  const { user, loading } = useAuthUser(true);
  if (loading || !user) return <Connecting text="Entrando na sala..." />;
  return <CaraOnline roomId={roomId} user={{ name: user.name, avatarUrl: user.avatarUrl }} deck={deck} />;
}
