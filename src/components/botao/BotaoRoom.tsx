"use client";

import { RoomScreens, WithUser } from "@/components/roomkit/RoomScreens";
import { Choice, SeatLobby } from "@/components/roomkit/SeatLobby";
import { useSeatSession } from "@/components/roomkit/useSeatSession";
import { type BotaoClientMessage, type BotaoView, GOAL_CHOICES } from "@/lib/botao/engine";
import { botaoLines } from "@/lib/botao/feed";
import { type BotaoSetup, setupMessages } from "@/lib/botao/setup";
import type { PartyUser } from "@/lib/party/usePartyRoom";
import { diffWith } from "@/lib/roomkit/feed";
import BotaoGame from "./BotaoGame";
import { BOTAO_RULES } from "./rules";

export const GOAL_OPTIONS = GOAL_CHOICES.map((value) => ({ value, label: value === 1 ? "1 gol" : `${value} gols` }));

function Online({ roomId, user, setup }: { roomId: string; user: PartyUser; setup?: BotaoSetup }) {
  const session = useSeatSession<BotaoView, BotaoClientMessage>({
    game: "botao",
    roomId,
    user,
    diff: (prev, next, me) => diffWith(botaoLines, prev, next, me),
    setup: setup && setupMessages(setup),
  });
  return (
    <RoomScreens
      game="botao"
      roomId={roomId}
      session={session}
      lobby={(exit) => (
        <SeatLobby
          game="botao"
          session={session}
          roomId={roomId}
          onExit={exit}
          rules={BOTAO_RULES}
          settings={(isHost) => (
            <Choice label="Vence quem fizer" options={GOAL_OPTIONS} value={session.view!.target as (typeof GOAL_CHOICES)[number]} onChange={isHost ? (goals) => session.send({ type: "set_target", goals }) : undefined} />
          )}
        />
      )}
      match={(exit, title) => <BotaoGame session={session} onExit={exit} title={title} />}
    />
  );
}

export default function BotaoRoom({ roomId, setup }: { roomId: string; setup?: BotaoSetup }) {
  return <WithUser game="botao">{(user) => <Online roomId={roomId} user={user} setup={setup} />}</WithUser>;
}
