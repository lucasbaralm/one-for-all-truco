"use client";

import { type ReactNode, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserX } from "lucide-react";
import { ConnectionProblem } from "@/components/ConnectionProblem";
import { RoomSwitch } from "@/components/rooms/RoomSwitch";
import { Button } from "@/components/ui/button";
import { GAMES, type Game } from "@/lib/games";
import type { PartyUser } from "@/lib/party/usePartyRoom";
import { BOT_LEVEL_LABEL } from "@/lib/roomkit/seats";
import { useAuthUser } from "@/lib/supabase/useAuthUser";
import { KitView, SeatSession, isSoloVsBots } from "./useSeatSession";

// Everything around the two screens of a room (waiting room and match): login, connecting, kicked, connection problem and
// "Trocar de jogo". The games only bring the two screens.

// After this time without connecting, the screen stops just spinning and says what is wrong.
const SLOW_CONNECT_MS = 5000;

function Connecting({ text, color }: { text: string; color: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center space-y-4 text-zinc-400">
      <Loader2 className="h-10 w-10 animate-spin" style={{ color }} />
      <p>{text}</p>
    </div>
  );
}

/** Waits for the login and hands over who is playing. */
export function WithUser({ game, children }: { game: Game; children: (user: PartyUser) => ReactNode }) {
  const { user, loading } = useAuthUser(true);
  if (loading || !user) return <Connecting text="Entrando na sala..." color={GAMES[game].accent} />;
  return children({ name: user.name, avatarUrl: user.avatarUrl });
}

interface RoomScreensProps<V extends KitView, M> {
  game: Game;
  roomId: string;
  session: SeatSession<V, M>;
  lobby: (exit: () => void) => ReactNode;
  match: (exit: () => void, title: string) => ReactNode;
}

export function RoomScreens<V extends KitView, M>({ game, roomId, session, lobby, match }: RoomScreensProps<V, M>) {
  const router = useRouter();
  const [slow, setSlow] = useState(false);
  const { view, me } = session;
  const hasState = !!view;
  const menu = `/lobby/${game}`;
  const back = `Voltar para ${GAMES[game].label}`;

  useEffect(() => {
    if (hasState) return;
    const timer = setTimeout(() => setSlow(true), SLOW_CONNECT_MS);
    return () => clearTimeout(timer);
  }, [hasState]);

  const exit = () => {
    session.send({ type: "leave" });
    router.push(menu);
  };

  if (session.status === "kicked") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <UserX className="h-12 w-12 text-red-400" />
        <p className="text-xl font-bold text-white">O host removeu você da sala.</p>
        <Button onClick={() => router.push(menu)}>{back}</Button>
      </div>
    );
  }
  if (!view) {
    if (slow || session.status === "unauthorized" || session.status === "auth_unavailable") {
      return <ConnectionProblem roomLabel={`sala ${roomId}`} status={session.status} backHref={menu} backLabel={back} />;
    }
    return <Connecting text={`Conectando à sala ${roomId}...`} color={GAMES[game].accent} />;
  }

  // "Me against bots" is a room like the others, only the title changes.
  let title = `Sala ${roomId}`;
  if (isSoloVsBots(view, me)) {
    const bots = view.players.filter((p) => p.bot);
    title = `Contra ${bots.length} ${bots.length === 1 ? "bot" : "bots"} · ${BOT_LEVEL_LABEL[bots[0].bot!]}`;
  }
  return (
    <RoomSwitch game={game} me={me} view={view} send={session.send}>
      {view.phase === "lobby" ? lobby(exit) : match(exit, title)}
    </RoomSwitch>
  );
}
