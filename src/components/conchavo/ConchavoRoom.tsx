"use client";

import { RoomScreens, WithUser } from "@/components/roomkit/RoomScreens";
import { SeatLobby } from "@/components/roomkit/SeatLobby";
import { useSeatSession } from "@/components/roomkit/useSeatSession";
import type { ConchavoView } from "@/lib/conchavo/engine";
import { diffConchavo } from "@/lib/conchavo/feed";
import type { ConchavoClientMessage } from "@/lib/conchavo/protocol";
import { type BotsSetup, botsSetupMessages } from "@/lib/conchavo/setup";
import type { PartyUser } from "@/lib/party/usePartyRoom";
import ConchavoGame from "./ConchavoGame";
import { CONCHAVO_RULES } from "./rules";

function Online({ roomId, user, setup }: { roomId: string; user: PartyUser; setup?: BotsSetup }) {
  const session = useSeatSession<ConchavoView, ConchavoClientMessage>({
    game: "conchavo",
    roomId,
    user,
    diff: (prev, next, me) => diffConchavo(prev, next, { me }),
    setup: setup && botsSetupMessages(setup),
  });
  return (
    <RoomScreens
      game="conchavo"
      roomId={roomId}
      session={session}
      lobby={(exit) => <SeatLobby game="conchavo" session={session} roomId={roomId} onExit={exit} rules={CONCHAVO_RULES} />}
      match={(exit, title) => <ConchavoGame session={session} onExit={exit} title={title} />}
    />
  );
}

export default function ConchavoRoom({ roomId, setup }: { roomId: string; setup?: BotsSetup }) {
  return <WithUser game="conchavo">{(user) => <Online roomId={roomId} user={user} setup={setup} />}</WithUser>;
}
