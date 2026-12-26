"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CallAudio } from "@/components/call/CallAudio";
import { ConnectionProblem } from "@/components/ConnectionProblem";
import { RoomSwitch } from "@/components/rooms/RoomSwitch";
import { useCall } from "@/lib/call/useCall";
import { useAuthUser } from "@/lib/supabase/useAuthUser";
import type { PartyUser } from "@/lib/party/usePartyRoom";
import MimicaGame from "./MimicaGame";
import MimicaLobbyRoom from "./MimicaLobbyRoom";
import { useMimicaSession } from "./useMimicaSession";

// After this long without connecting, the screen stops just spinning and says what is wrong.
const SLOW_CONNECT_MS = 5000;

function Connecting({ text }: { text: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center space-y-4 text-zinc-400">
      <Loader2 className="h-10 w-10 animate-spin text-emerald-400" />
      <p>{text}</p>
    </div>
  );
}

function MimicaOnline({ roomId, user }: { roomId: string; user: PartyUser }) {
  const router = useRouter();
  const session = useMimicaSession(roomId, user);
  const [slow, setSlow] = useState(false);
  const view = session.view;
  const hasState = !!view;

  // The videocall lives here (and not in the lobby or the match) so it stays up when the screen switches from one to the other.
  // It only connects with those at the table; whoever is just watching does not join the call.
  const seated = !!view?.players.some((p) => p.id === user.name);
  const peerKey = view && seated ? view.players.filter((p) => p.id !== user.name).map((p) => p.id).join("|") : "";
  const peers = useMemo(() => (peerKey ? peerKey.split("|") : []), [peerKey]);
  const inTurn = !!view && view.mimerId === user.name && (view.phase === "picking" || view.phase === "miming");
  const call = useCall({
    me: user.name,
    peers,
    sendSignal: session.sendSignal,
    subscribe: session.subscribeSignals,
    // The mime performer raises the video quality and has the microphone cut (no sound).
    highQuality: inTurn,
    micLocked: !!view && view.mimerId === user.name && view.phase === "miming",
  });

  useEffect(() => {
    if (hasState) return;
    const timer = setTimeout(() => setSlow(true), SLOW_CONNECT_MS);
    return () => clearTimeout(timer);
  }, [hasState]);

  const exit = () => {
    call.leave();
    session.send({ type: "leave" });
    router.push("/lobby/mimica");
  };

  if (session.status === "kicked") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <UserX className="h-12 w-12 text-red-400" />
        <p className="text-xl font-bold text-white">O host removeu você da sala.</p>
        <Button onClick={() => router.push("/lobby/mimica")}>Voltar ao menu da Mímica</Button>
      </div>
    );
  }
  if (!view) {
    if (slow || session.status === "unauthorized" || session.status === "auth_unavailable") {
      return <ConnectionProblem roomLabel={`sala ${roomId}`} status={session.status} backHref="/lobby/mimica" backLabel="Voltar ao menu da Mímica" />;
    }
    return <Connecting text={`Conectando à sala ${roomId}...`} />;
  }
  return (
    <RoomSwitch game="mimica" me={session.me} view={view} send={session.send}>
      {/* the call sound lives here, kept up on both screens (lobby and match) */}
      <CallAudio peers={call.peers} />
      {view.phase === "lobby" ? (
        <MimicaLobbyRoom session={session} call={call} roomId={roomId} onExit={exit} />
      ) : (
        <MimicaGame session={session} call={call} onExit={exit} title={`Sala ${roomId}`} />
      )}
    </RoomSwitch>
  );
}

export default function MimicaRoom({ roomId }: { roomId: string }) {
  const { user, loading } = useAuthUser(true);
  if (loading || !user) return <Connecting text="Entrando na sala..." />;
  return <MimicaOnline roomId={roomId} user={{ name: user.name, avatarUrl: user.avatarUrl }} />;
}
