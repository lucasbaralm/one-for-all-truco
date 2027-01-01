"use client";

import { RoomScreens, WithUser } from "@/components/roomkit/RoomScreens";
import { SeatLobby } from "@/components/roomkit/SeatLobby";
import { useSeatSession } from "@/components/roomkit/useSeatSession";
import type { DamasView } from "@/lib/damas/engine";
import { diffDamas } from "@/lib/damas/feed";
import type { DamasClientMessage } from "@/lib/damas/protocol";
import { type BotsSetup, botsSetupMessages } from "@/lib/damas/setup";
import type { PartyUser } from "@/lib/party/usePartyRoom";
import DamasGame from "./DamasGame";
import { DAMAS_RULES } from "./rules";

function DamasOnline({ roomId, user, setup }: { roomId: string; user: PartyUser; setup?: BotsSetup }) {
  const session = useSeatSession<DamasView, DamasClientMessage>({
    game: "damas",
    roomId,
    user,
    diff: (prev, next, me) => diffDamas(prev, next, { me }),
    setup: setup && botsSetupMessages(setup),
  });
  return (
    <RoomScreens
      game="damas"
      roomId={roomId}
      session={session}
      lobby={(exit) => <SeatLobby game="damas" session={session} roomId={roomId} onExit={exit} rules={DAMAS_RULES} />}
      match={(exit, title) => <DamasGame session={session} onExit={exit} title={title} />}
    />
  );
}

export default function DamasRoom({ roomId, setup }: { roomId: string; setup?: BotsSetup }) {
  return <WithUser game="damas">{(user) => <DamasOnline roomId={roomId} user={user} setup={setup} />}</WithUser>;
}
