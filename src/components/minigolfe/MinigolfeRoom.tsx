"use client";

import { useCallback, useState } from "react";
import { RoomScreens, WithUser } from "@/components/roomkit/RoomScreens";
import { Choice, SeatLobby } from "@/components/roomkit/SeatLobby";
import { useSeatSession } from "@/components/roomkit/useSeatSession";
import { golfClock } from "@/lib/minigolfe/clock";
import { HOLE_CHOICES, type MinigolfeClientMessage, type MinigolfeView } from "@/lib/minigolfe/engine";
import { minigolfeLines } from "@/lib/minigolfe/feed";
import { type MinigolfeSetup, setupMessages } from "@/lib/minigolfe/setup";
import type { PartyUser } from "@/lib/party/usePartyRoom";
import { diffWith } from "@/lib/roomkit/feed";
import MinigolfeGame from "./MinigolfeGame";
import { MINIGOLFE_RULES } from "./rules";

export const HOLE_OPTIONS = HOLE_CHOICES.map((value) => ({ value, label: `${value} buracos` }));
export const HOLE_HINT = "Do mais fácil ao mais difícil, sorteados a cada partida.";

function Online({ roomId, user, setup }: { roomId: string; user: PartyUser; setup?: MinigolfeSetup }) {
  const [golf] = useState(golfClock);
  const session = useSeatSession<MinigolfeView, MinigolfeClientMessage>({
    game: "minigolfe",
    roomId,
    user,
    diff: (prev, next, me) => {
      // Every message sets the clock of the pinwheel and of the balls.
      golf.heard(next.now, next.rate, Date.now());
      return diffWith(minigolfeLines, prev, next, me);
    },
    setup: setup && setupMessages(setup),
  });
  const clock = useCallback(() => golf.read(Date.now()), [golf]);
  return (
    <RoomScreens
      game="minigolfe"
      roomId={roomId}
      session={session}
      lobby={(exit) => (
        <SeatLobby
          game="minigolfe"
          session={session}
          roomId={roomId}
          onExit={exit}
          rules={MINIGOLFE_RULES}
          settings={(isHost) => (
            <Choice label="Tamanho do campo" options={HOLE_OPTIONS} value={session.view!.holes as (typeof HOLE_CHOICES)[number]} onChange={isHost ? (holes) => session.send({ type: "set_holes", holes }) : undefined} hint={HOLE_HINT} />
          )}
        />
      )}
      match={(exit, title) => <MinigolfeGame session={session} clock={clock} onExit={exit} title={title} />}
    />
  );
}

export default function MinigolfeRoom({ roomId, setup }: { roomId: string; setup?: MinigolfeSetup }) {
  return <WithUser game="minigolfe">{(user) => <Online roomId={roomId} user={user} setup={setup} />}</WithUser>;
}
