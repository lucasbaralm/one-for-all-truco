"use client";

import { RoomScreens, WithUser } from "@/components/roomkit/RoomScreens";
import { SeatLobby } from "@/components/roomkit/SeatLobby";
import { useSeatSession } from "@/components/roomkit/useSeatSession";
import type { PartyUser } from "@/lib/party/usePartyRoom";
import type { MemoriaView } from "@/lib/memoria/engine";
import { diffMemoria } from "@/lib/memoria/feed";
import type { MemoriaClientMessage } from "@/lib/memoria/protocol";
import { type BotsSetup, botsSetupMessages } from "@/lib/memoria/setup";
import MemoriaGame from "./MemoriaGame";
import { MemoriaSettings } from "./MemoriaSettings";
import { RULES } from "./rules";

function MemoriaOnline({ roomId, user, setup }: { roomId: string; user: PartyUser; setup?: BotsSetup }) {
  const session = useSeatSession<MemoriaView, MemoriaClientMessage>({
    game: "memoria",
    roomId,
    user,
    diff: (prev, next, me) => diffMemoria(prev, next, { me }),
    setup: setup && botsSetupMessages(setup),
  });
  const { view, send } = session;
  return (
    <RoomScreens
      game="memoria"
      roomId={roomId}
      session={session}
      lobby={(exit) => (
        <SeatLobby
          game="memoria"
          session={session}
          roomId={roomId}
          onExit={exit}
          rules={RULES}
          settings={(isHost) =>
            view && (
              <MemoriaSettings
                deck={view.deck}
                pairs={view.pairs}
                onDeck={isHost ? (deck) => send({ type: "set_deck", deck }) : undefined}
                onPairs={isHost ? (pairs) => send({ type: "set_pairs", pairs }) : undefined}
              />
            )
          }
        />
      )}
      match={(exit, title) => <MemoriaGame session={session} title={title} onExit={exit} />}
    />
  );
}

export default function MemoriaRoom({ roomId, setup }: { roomId: string; setup?: BotsSetup }) {
  return <WithUser game="memoria">{(user) => <MemoriaOnline roomId={roomId} user={user} setup={setup} />}</WithUser>;
}
