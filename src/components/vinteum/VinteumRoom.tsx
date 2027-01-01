"use client";

import { RoomScreens, WithUser } from "@/components/roomkit/RoomScreens";
import { Choice, SeatLobby } from "@/components/roomkit/SeatLobby";
import { type SeatSession, useSeatSession } from "@/components/roomkit/useSeatSession";
import type { PartyUser } from "@/lib/party/usePartyRoom";
import { diffWith } from "@/lib/roomkit/feed";
import { ROUND_CHOICES, START_CHIPS, type VinteumClientMessage, type VinteumView } from "@/lib/vinteum/engine";
import { vinteumLines } from "@/lib/vinteum/feed";
import { type BotsSetup, botsSetupMessages } from "@/lib/vinteum/setup";
import VinteumGame from "./VinteumGame";
import { VINTEUM_RULES } from "./rules";

export type VinteumSession = SeatSession<VinteumView, VinteumClientMessage>;

export const ROUND_OPTIONS = ROUND_CHOICES.map((n) => ({ value: n as number, label: `${n} rodadas` }));

const diff = (prev: VinteumView | null, next: VinteumView, me: string) => diffWith(vinteumLines, prev, next, me);

function Online({ roomId, user, setup }: { roomId: string; user: PartyUser; setup?: BotsSetup }) {
  const session: VinteumSession = useSeatSession<VinteumView, VinteumClientMessage>({ game: "vinteum", roomId, user, diff, setup: setup && botsSetupMessages(setup) });
  return (
    <RoomScreens
      game="vinteum"
      roomId={roomId}
      session={session}
      lobby={(exit) => (
        <SeatLobby
          game="vinteum"
          session={session}
          roomId={roomId}
          onExit={exit}
          rules={VINTEUM_RULES}
          settings={(isHost) => (
            <Choice
              label="Partida"
              options={ROUND_OPTIONS}
              value={session.view!.rounds}
              onChange={isHost ? (rounds) => session.send({ type: "set_rounds", rounds }) : undefined}
              hint={`Cada um começa com ${START_CHIPS} fichas de brincadeira.`}
            />
          )}
        />
      )}
      match={(exit, title) => <VinteumGame session={session} onExit={exit} title={title} />}
    />
  );
}

export default function VinteumRoom({ roomId, setup }: { roomId: string; setup?: BotsSetup }) {
  return <WithUser game="vinteum">{(user) => <Online roomId={roomId} user={user} setup={setup} />}</WithUser>;
}
