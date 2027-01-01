"use client";

import { useEffect, useState } from "react";
import { RoomScreens, WithUser } from "@/components/roomkit/RoomScreens";
import { SeatLobby } from "@/components/roomkit/SeatLobby";
import { useSeatSession } from "@/components/roomkit/useSeatSession";
import type { PartyUser } from "@/lib/party/usePartyRoom";
import { diffWith } from "@/lib/roomkit/feed";
import type { ThemeId } from "@/lib/trivia/config";
import type { TriviaClientMessage, TriviaView } from "@/lib/trivia/engine";
import { triviaLines } from "@/lib/trivia/feed";
import { type BotsSetup, type TriviaSettings as Settings, botsSetupMessages } from "@/lib/trivia/setup";
import TriviaGame from "./TriviaGame";
import { TriviaSettings } from "./TriviaSettings";
import { TRIVIA_RULES } from "./rules";

function Online({ roomId, user, setup }: { roomId: string; user: PartyUser; setup?: BotsSetup }) {
  const session = useSeatSession<TriviaView, TriviaClientMessage>({
    game: "trivia",
    roomId,
    user,
    diff: (prev, next, me) => diffWith(triviaLines, prev, next, me),
    setup: setup && botsSetupMessages(setup),
  });
  // Themes are sent as a whole list: taps in a row build on the last one, not on what the server has already sent back.
  const [draft, setDraft] = useState<ThemeId[] | null>(null);
  useEffect(() => {
    if (!draft) return;
    const t = setTimeout(() => setDraft(null), 1200);
    return () => clearTimeout(t);
  }, [draft]);
  const change = ({ themes, count, seconds }: Partial<Settings>) => {
    if (themes) {
      setDraft(themes);
      session.send({ type: "set_themes", themes });
    }
    if (count) session.send({ type: "set_count", count });
    if (seconds) session.send({ type: "set_seconds", seconds });
  };
  return (
    <RoomScreens
      game="trivia"
      roomId={roomId}
      session={session}
      lobby={(exit) => (
        <SeatLobby game="trivia" session={session} roomId={roomId} onExit={exit} rules={TRIVIA_RULES} settings={(isHost) => <TriviaSettings value={{ ...session.view!, themes: draft ?? session.view!.themes }} onChange={isHost ? change : undefined} />} />
      )}
      match={(exit, title) => <TriviaGame session={session} onExit={exit} title={title} />}
    />
  );
}

export default function TriviaRoom({ roomId, setup }: { roomId: string; setup?: BotsSetup }) {
  return <WithUser game="trivia">{(user) => <Online roomId={roomId} user={user} setup={setup} />}</WithUser>;
}
