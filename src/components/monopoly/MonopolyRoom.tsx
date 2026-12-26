"use client";

import { type ReactNode, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConnectionProblem } from "@/components/ConnectionProblem";
import { RoomSwitch } from "@/components/rooms/RoomSwitch";
import type { EditionId } from "@/lib/monopoly/editions";
import { BOT_LEVEL_LABEL } from "@/lib/monopoly/labels";
import type { BotsSetup } from "@/lib/monopoly/setup";
import { useAuthUser } from "@/lib/supabase/useAuthUser";
import type { PartyUser } from "@/lib/party/usePartyRoom";
import { EDITION_UI, lobbyHref } from "./edition-ui";
import MonopolyGame from "./MonopolyGame";
import MonopolyLobbyRoom from "./MonopolyLobbyRoom";
import { isSoloVsBots, useMonopolySession } from "./useMonopolySession";

// After this time without connecting, the screen stops just spinning and says what is wrong.
const SLOW_CONNECT_MS = 5000;

function Connecting({ text }: { text: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center space-y-4 text-zinc-400">
      <Loader2 className="h-10 w-10 animate-spin text-emerald-400" />
      <p>{text}</p>
    </div>
  );
}

function MonopolyOnline({ edition, roomId, user, setup }: { edition: EditionId; roomId: string; user: PartyUser; setup?: BotsSetup }) {
  const router = useRouter();
  const ui = EDITION_UI[edition];
  const session = useMonopolySession(edition, roomId, user, setup);
  const [slow, setSlow] = useState(false);
  const hasState = !!session.view;

  useEffect(() => {
    if (hasState) return;
    const timer = setTimeout(() => setSlow(true), SLOW_CONNECT_MS);
    return () => clearTimeout(timer);
  }, [hasState]);

  const exit = () => {
    session.send({ type: "leave" });
    router.push(lobbyHref(edition));
  };

  if (session.status === "kicked") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <UserX className="h-12 w-12 text-red-400" />
        <p className="text-xl font-bold text-white">O host removeu você da sala.</p>
        <Button onClick={() => router.push(lobbyHref(edition))}>Voltar ao menu do {ui.title}</Button>
      </div>
    );
  }
  if (!session.view) {
    if (slow || session.status === "unauthorized" || session.status === "auth_unavailable") {
      return <ConnectionProblem roomLabel={`sala ${roomId}`} status={session.status} backHref={lobbyHref(edition)} backLabel={`Voltar ao menu do ${ui.title}`} />;
    }
    return <Connecting text={`Conectando à sala ${roomId}...`} />;
  }
  const withSwitch = (screen: ReactNode) => (
    <RoomSwitch game={edition} me={session.me} view={session.view} send={session.send}>
      {screen}
    </RoomSwitch>
  );
  if (session.view.phase === "lobby") return withSwitch(<MonopolyLobbyRoom session={session} roomId={roomId} onExit={exit} />);

  // "Me against bots" is a room like the others, only the title changes.
  let title = `${ui.title} · sala ${roomId}`;
  if (isSoloVsBots(session.view, session.me)) {
    const bots = session.view.players.filter((p) => p.bot);
    title = `${ui.title} · contra ${bots.length} ${bots.length === 1 ? "bot" : "bots"} · ${BOT_LEVEL_LABEL[bots[0].bot!]}`;
  }
  return withSwitch(<MonopolyGame session={session} onExit={exit} title={title} />);
}

export default function MonopolyRoom({ edition, roomId, setup }: { edition: EditionId; roomId: string; setup?: BotsSetup }) {
  const { user, loading } = useAuthUser(true);
  if (loading || !user) return <Connecting text="Entrando na sala..." />;
  return <MonopolyOnline edition={edition} roomId={roomId} user={{ name: user.name, avatarUrl: user.avatarUrl }} setup={setup} />;
}
