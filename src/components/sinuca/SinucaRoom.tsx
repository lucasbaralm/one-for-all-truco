"use client";

import { useEffect } from "react";
import { Shuffle } from "lucide-react";
import { RoomScreens, WithUser } from "@/components/roomkit/RoomScreens";
import { SeatLobby } from "@/components/roomkit/SeatLobby";
import { useSeatSession } from "@/components/roomkit/useSeatSession";
import { Button } from "@/components/ui/button";
import type { PartyUser } from "@/lib/party/usePartyRoom";
import { diffWith } from "@/lib/roomkit/feed";
import { type SinucaClientMessage, type SinucaView, sideOfSeat } from "@/lib/sinuca/engine";
import { SIDE_COLOR, SINUCA_ERROR_LABEL, sinucaLines } from "@/lib/sinuca/feed";
import { type SinucaSetup, setupMessages } from "@/lib/sinuca/setup";
import SinucaGame, { type SinucaSession } from "./SinucaGame";
import { SINUCA_RULES } from "./rules";

/** Who plays against whom with the people in the room now. */
function Sides({ session, isHost }: { session: SinucaSession; isHost: boolean }) {
  const { error, clearError } = session;
  // An error of the waiting room must not wait to appear in the match: what matters is already written here.
  useEffect(() => {
    if (error) clearError();
  }, [error, clearError]);
  const { players } = session.view!;
  const side = (s: 0 | 1) => players.filter((_, i) => sideOfSeat(i) === s).map((p) => (p.id === session.me ? "você" : p.name)).join(" e ");
  if (players.length === 3)
    return (
      <p className="text-sm font-bold text-amber-300" data-sinuca-odd="">
        {SINUCA_ERROR_LABEL.odd_players}
      </p>
    );
  if (players.length < 2) return <p className="text-sm text-zinc-300">Com 2 é um contra um. Com 4 são duas duplas.</p>;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm font-bold text-white" data-sinuca-sides="">
        <span style={{ color: SIDE_COLOR[0] }}>{side(0)}</span> contra <span style={{ color: SIDE_COLOR[1] }}>{side(1)}</span>
      </p>
      {players.length === 4 && isHost && (
        <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => session.send({ type: "swap_pairs" })} data-sinuca-swap="">
          <Shuffle className="h-3.5 w-3.5" /> Trocar as duplas
        </Button>
      )}
    </div>
  );
}

function Online({ roomId, user, setup }: { roomId: string; user: PartyUser; setup?: SinucaSetup }) {
  const session = useSeatSession<SinucaView, SinucaClientMessage>({
    game: "sinuca",
    roomId,
    user,
    diff: (prev, next, me) => diffWith(sinucaLines, prev, next, me),
    setup: setup && setupMessages(setup),
  });
  return (
    <RoomScreens
      game="sinuca"
      roomId={roomId}
      session={session}
      lobby={(exit) => <SeatLobby game="sinuca" session={session} roomId={roomId} onExit={exit} rules={SINUCA_RULES} settings={(isHost) => <Sides session={session} isHost={isHost} />} />}
      match={(exit, title) => <SinucaGame session={session} onExit={exit} title={title} />}
    />
  );
}

export default function SinucaRoom({ roomId, setup }: { roomId: string; setup?: SinucaSetup }) {
  return <WithUser game="sinuca">{(user) => <Online roomId={roomId} user={user} setup={setup} />}</WithUser>;
}
