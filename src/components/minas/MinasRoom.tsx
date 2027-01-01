"use client";

import { RoomScreens, WithUser } from "@/components/roomkit/RoomScreens";
import { Choice, SeatLobby } from "@/components/roomkit/SeatLobby";
import { useSeatSession } from "@/components/roomkit/useSeatSession";
import { FIELDS, FIELD_IDS, type FieldId, type MinasClientMessage, type MinasView } from "@/lib/minas/engine";
import { minasLines } from "@/lib/minas/feed";
import { type BotsSetup, botsSetupMessages } from "@/lib/minas/setup";
import type { PartyUser } from "@/lib/party/usePartyRoom";
import { diffWith } from "@/lib/roomkit/feed";
import MinasGame from "./MinasGame";
import { MINAS_RULES } from "./rules";

const FIELD_OPTIONS = FIELD_IDS.map((value) => ({ value, label: FIELDS[value].label }));

export function FieldChoice({ value, onChange }: { value: FieldId; onChange?: (field: FieldId) => void }) {
  const { cols, rows, mines } = FIELDS[value];
  return <Choice label="Campo" options={FIELD_OPTIONS} value={value} onChange={onChange} hint={`${cols} por ${rows} casas, ${mines} minas`} />;
}

function Online({ roomId, user, setup }: { roomId: string; user: PartyUser; setup?: BotsSetup }) {
  const session = useSeatSession<MinasView, MinasClientMessage>({
    game: "minas",
    roomId,
    user,
    diff: (prev, next, me) => diffWith(minasLines, prev, next, me),
    setup: setup && botsSetupMessages(setup),
  });
  return (
    <RoomScreens
      game="minas"
      roomId={roomId}
      session={session}
      lobby={(exit) => (
        <SeatLobby
          game="minas"
          session={session}
          roomId={roomId}
          onExit={exit}
          rules={MINAS_RULES}
          settings={(isHost) => <FieldChoice value={session.view!.field} onChange={isHost ? (field) => session.send({ type: "set_field", field }) : undefined} />}
        />
      )}
      match={(exit, title) => <MinasGame session={session} onExit={exit} title={title} />}
    />
  );
}

export default function MinasRoom({ roomId, setup }: { roomId: string; setup?: BotsSetup }) {
  return <WithUser game="minas">{(user) => <Online roomId={roomId} user={user} setup={setup} />}</WithUser>;
}
