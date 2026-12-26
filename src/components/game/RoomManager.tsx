"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Crown, GripVertical, Loader2, Play, Users, WifiOff } from "lucide-react";
import { Reorder } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConnectionProblem } from "@/components/ConnectionProblem";
import { ChangeGameButton, RoomSwitch } from "@/components/rooms/RoomSwitch";
import { MIN_PLAYERS, reorderSeats } from "@/lib/game/lobby";
import type { PartyUser } from "@/lib/party/usePartyRoom";
import { useAuthUser } from "@/lib/supabase/useAuthUser";
import GameBoard from "./GameBoard";
import { PlayerAvatar } from "./PlayerAvatar";
import { type FodinhaSession, useFodinhaSession } from "./useFodinhaSession";

// After this time without connecting, the screen stops just spinning and says what is wrong.
const SLOW_CONNECT_MS = 5000;
/** After dropping a dragged seat, how long my own order stays on screen while the server's answer comes back. */
const REORDER_ECHO_MS = 600;

function Connecting({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center justify-center space-y-4 flex-1 text-zinc-400">
      <Loader2 className="w-10 h-10 animate-spin text-red-500" />
      <p>{text}</p>
    </div>
  );
}

function FodinhaOnline({ roomId, user, testMode }: { roomId: string; user: PartyUser; testMode: boolean }) {
  const router = useRouter();
  const session = useFodinhaSession(roomId, user, testMode);
  const [slow, setSlow] = useState(false);
  const { lobby, phase } = session;
  const hasLobby = !!lobby;

  useEffect(() => {
    if (hasLobby) return;
    const timer = setTimeout(() => setSlow(true), SLOW_CONNECT_MS);
    return () => clearTimeout(timer);
  }, [hasLobby]);

  if (!lobby) {
    if (slow || session.status === "unauthorized" || session.status === "auth_unavailable") {
      return <ConnectionProblem roomLabel={`sala ${roomId}`} status={session.status} backHref="/lobby/fodinha" backLabel="Voltar ao menu da Fodinha" />;
    }
    return <Connecting text={`Conectando à sala ${roomId}...`} />;
  }

  const exit = () => {
    session.send({ type: "leave" });
    router.push("/lobby/fodinha");
  };

  return (
    <RoomSwitch game="fodinha" me={session.me} view={{ phase, hostId: lobby.hostId, players: lobby.players }} send={session.send}>
      {phase !== "lobby" ? (
        <GameBoard session={session} seats={lobby.players} onExit={exit} />
      ) : testMode ? (
        <Connecting text="Chamando os robôs..." />
      ) : (
        <WaitingRoom session={session} roomId={roomId} />
      )}
    </RoomSwitch>
  );
}

function WaitingRoom({ session, roomId }: { session: FodinhaSession; roomId: string }) {
  const { me, status } = session;
  const lobby = session.lobby!;
  const isHost = lobby.hostId === me;
  const canStart = lobby.players.filter((p) => p.connected).length >= MIN_PLAYERS;

  // While I drag, my own order wins over whatever arrives from the server (otherwise the seat jumps back mid drag).
  const [dragOrder, setDragOrder] = useState<string[] | null>(null);
  const release = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (release.current && clearTimeout(release.current)), []);
  const seats = dragOrder ? reorderSeats(lobby, dragOrder).players : lobby.players;

  const handleSeatReorder = (order: string[]) => {
    if (release.current) clearTimeout(release.current);
    setDragOrder(order);
    session.send({ type: "reorder", order });
  };
  const handleDrop = () => {
    if (release.current) clearTimeout(release.current);
    release.current = setTimeout(() => setDragOrder(null), REORDER_ECHO_MS);
  };

  return (
    <div className="w-full max-w-2xl mx-auto space-y-6 pt-10 min-h-0 flex-1 overflow-y-auto pb-6" data-fodinha-lobby="">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-3xl font-black text-white">Sala: {roomId}</h2>
          <p className="text-zinc-400">Aguardando jogadores...</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <div className="flex items-center gap-2 bg-zinc-900 px-4 py-2 rounded-full border border-zinc-800">
            <Users className="w-5 h-5 text-zinc-400" />
            <span className="text-white font-bold">{lobby.players.length}</span>
          </div>
          <ChangeGameButton variant="lobby" />
        </div>
      </div>

      {status === "reconnecting" && (
        <p className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm font-semibold text-red-200">
          <WifiOff className="h-4 w-4" /> Conexão caiu, reconectando…
        </p>
      )}

      <Card className="bg-zinc-900 border-zinc-800">
        <CardHeader>
          <CardTitle className="text-white">Jogadores na Mesa</CardTitle>
          <p className="text-zinc-500 text-sm">Arraste pra trocar a ordem dos assentos antes de começar.</p>
        </CardHeader>
        <CardContent>
          {/* the values are the names, not the seat objects: every message from the server brings new objects */}
          <Reorder.Group as="div" axis="y" values={seats.map((p) => p.id)} onReorder={handleSeatReorder} className="space-y-3">
            {seats.map((p) => (
              <Reorder.Item
                as="div"
                key={p.id}
                value={p.id}
                onDragEnd={handleDrop}
                whileDrag={{ scale: 1.03, boxShadow: "0 12px 28px rgba(0,0,0,0.45)", zIndex: 10 }}
                className="flex items-center justify-between gap-2 bg-zinc-950 p-4 rounded-xl border border-zinc-800/50 cursor-grab active:cursor-grabbing"
                data-fodinha-seat={p.id}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <GripVertical className="w-4 h-4 text-zinc-600 shrink-0" />
                  <PlayerAvatar avatarUrl={p.avatarUrl} name={p.name} />
                  <div className={`min-w-0 ${p.connected ? "" : "opacity-60"}`}>
                    <span className="block truncate text-white font-medium text-lg">
                      {p.name} {p.id === me ? "(Você)" : ""}
                    </span>
                    {!p.connected && <span className="block text-xs text-zinc-400">Reconectando…</span>}
                  </div>
                </div>
                {p.id === lobby.hostId && (
                  <div className="flex items-center gap-1 text-yellow-500 bg-yellow-500/10 px-3 py-1 rounded-full text-sm font-bold shrink-0">
                    <Crown className="w-4 h-4" /> Host
                  </div>
                )}
              </Reorder.Item>
            ))}
          </Reorder.Group>
        </CardContent>
      </Card>

      {isHost ? (
        <Button
          onClick={() => session.send({ type: "start" })}
          disabled={!canStart}
          className="w-full h-14 bg-red-600 hover:bg-red-700 text-white font-bold text-xl rounded-xl"
          data-fodinha-start=""
        >
          {!canStart ? (
            "Aguardando mais jogadores..."
          ) : (
            <span className="flex items-center gap-2">
              <Play className="w-5 h-5 fill-current" /> Iniciar Partida
            </span>
          )}
        </Button>
      ) : (
        <div className="text-center p-6 bg-zinc-900 rounded-xl border border-zinc-800">
          <Loader2 className="w-6 h-6 animate-spin text-red-500 mx-auto mb-2" />
          <p className="text-zinc-400">Aguardando o host iniciar a partida...</p>
        </div>
      )}
    </div>
  );
}

export default function RoomManager({ roomId, testMode = false }: { roomId: string; testMode?: boolean }) {
  const { user, loading } = useAuthUser(true);
  if (loading || !user) return <Connecting text="Entrando na sala..." />;
  return <FodinhaOnline roomId={roomId} user={{ name: user.name, avatarUrl: user.avatarUrl }} testMode={testMode} />;
}
