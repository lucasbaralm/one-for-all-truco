"use client";

import { useState } from "react";
import { RoomScreens, WithUser } from "@/components/roomkit/RoomScreens";
import { Choice, SeatLobby } from "@/components/roomkit/SeatLobby";
import { useSeatSession } from "@/components/roomkit/useSeatSession";
import type { PartyUser } from "@/lib/party/usePartyRoom";
import { ROUND_CHOICES, type RabiscoView, SECONDS_CHOICES } from "@/lib/rabisco/engine";
import { diffRabisco } from "@/lib/rabisco/feed";
import { ROUNDS_LABEL } from "@/lib/rabisco/labels";
import type { RabiscoClientMessage } from "@/lib/rabisco/protocol";
import RabiscoGame from "./RabiscoGame";
import { RULES } from "./rules";
import { Sketch } from "./sketch";

function RabiscoOnline({ roomId, user }: { roomId: string; user: PartyUser }) {
  // The drawing arrives apart from the state and lives outside React (see sketch.ts).
  const [sketch] = useState(() => new Sketch());
  const session = useSeatSession<RabiscoView, RabiscoClientMessage>({
    game: "rabisco",
    roomId,
    user,
    diff: (prev, next, me) => diffRabisco(prev, next, { me }),
    onOther: (message) => sketch.receive(message),
  });
  const { view, send } = session;
  return (
    <RoomScreens
      game="rabisco"
      roomId={roomId}
      session={session}
      lobby={(exit) => (
        <SeatLobby
          game="rabisco"
          session={session}
          roomId={roomId}
          onExit={exit}
          rules={RULES}
          bots={false}
          settings={(isHost) =>
            view && (
              <>
                <Choice
                  label="Voltas"
                  options={ROUND_CHOICES.map((n) => ({ value: n, label: ROUNDS_LABEL(n) }))}
                  value={view.rounds}
                  onChange={isHost ? (rounds) => send({ type: "set_rounds", rounds }) : undefined}
                  hint="Em cada volta, todo mundo desenha uma vez."
                />
                <Choice
                  label="Tempo de cada desenho"
                  options={SECONDS_CHOICES.map((n) => ({ value: n, label: `${n} s` }))}
                  value={view.seconds}
                  onChange={isHost ? (seconds) => send({ type: "set_seconds", seconds }) : undefined}
                />
              </>
            )
          }
        />
      )}
      match={(exit, title) => <RabiscoGame session={session} sketch={sketch} title={title} onExit={exit} />}
    />
  );
}

export default function RabiscoRoom({ roomId }: { roomId: string }) {
  return <WithUser game="rabisco">{(user) => <RabiscoOnline roomId={roomId} user={user} />}</WithUser>;
}
