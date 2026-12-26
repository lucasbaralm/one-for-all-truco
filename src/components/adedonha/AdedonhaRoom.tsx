"use client";

import { type ReactNode, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConnectionProblem } from "@/components/ConnectionProblem";
import { RoomSwitch } from "@/components/rooms/RoomSwitch";
import { useAuthUser } from "@/lib/supabase/useAuthUser";
import type { PartyUser } from "@/lib/party/usePartyRoom";
import AdedonhaGame from "./AdedonhaGame";
import AdedonhaLobbyRoom from "./AdedonhaLobbyRoom";
import { useAdedonhaSession } from "./useAdedonhaSession";

// After this long without connecting, the screen stops just spinning and says what is wrong.
const SLOW_CONNECT_MS = 5000;

function Connecting({ text }: { text: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center space-y-4 text-zinc-400">
      <Loader2 className="h-10 w-10 animate-spin text-cyan-400" />
      <p>{text}</p>
    </div>
  );
}

function AdedonhaOnline({ roomId, user }: { roomId: string; user: PartyUser }) {
  const router = useRouter();
  const session = useAdedonhaSession(roomId, user);
  const [slow, setSlow] = useState(false);
  const hasState = !!session.view;

  useEffect(() => {
    if (hasState) return;
    const timer = setTimeout(() => setSlow(true), SLOW_CONNECT_MS);
    return () => clearTimeout(timer);
  }, [hasState]);

  const exit = () => {
    session.send({ type: "leave" });
    router.push("/lobby/adedonha");
  };

  if (session.status === "kicked") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <UserX className="h-12 w-12 text-red-400" />
        <p className="text-xl font-bold text-white">O host removeu você da sala.</p>
        <Button onClick={() => router.push("/lobby/adedonha")}>Voltar ao menu da Adedonha</Button>
      </div>
    );
  }
  if (!session.view) {
    if (slow || session.status === "unauthorized" || session.status === "auth_unavailable") {
      return <ConnectionProblem roomLabel={`sala ${roomId}`} status={session.status} backHref="/lobby/adedonha" backLabel="Voltar ao menu da Adedonha" />;
    }
    return <Connecting text={`Conectando à sala ${roomId}...`} />;
  }
  const withSwitch = (screen: ReactNode) => (
    <RoomSwitch game="adedonha" me={session.me} view={session.view} send={session.send}>
      {screen}
    </RoomSwitch>
  );
  if (session.view.phase === "lobby") return withSwitch(<AdedonhaLobbyRoom session={session} roomId={roomId} onExit={exit} />);
  return withSwitch(<AdedonhaGame session={session} onExit={exit} title={`Sala ${roomId}`} />);
}

export default function AdedonhaRoom({ roomId }: { roomId: string }) {
  const { user, loading } = useAuthUser(true);
  if (loading || !user) return <Connecting text="Entrando na sala..." />;
  return <AdedonhaOnline roomId={roomId} user={{ name: user.name, avatarUrl: user.avatarUrl }} />;
}
