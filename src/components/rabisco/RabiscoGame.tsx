"use client";

import "./rabisco.css";
import { type CSSProperties, type MouseEvent, useEffect, useState } from "react";
import { useKeyboardInset } from "@/components/adedonha/useKeyboardInset";
import { GameFrame, useEventSounds } from "@/components/roomkit/GameFrame";
import type { SeatSession } from "@/components/roomkit/useSeatSession";
import { playerColor } from "@/lib/playerColors";
import type { RabiscoView } from "@/lib/rabisco/engine";
import { RABISCO_ERROR_LABEL, type RabiscoClientMessage } from "@/lib/rabisco/protocol";
import { myChips, resultLabel, standingLine } from "@/lib/rabisco/summary";
import { GuessField, GuessList } from "./Guesses";
import { PickWord, TurnNote, Waiting } from "./Overlays";
import { Paper } from "./Paper";
import { RULES } from "./rules";
import { Scores } from "./Scores";
import { sfx } from "./sfx";
import type { Sketch } from "./sketch";
import { statusOf } from "./status";
import { FIRST_TOOL, Tools } from "./Tools";
import { WordBar } from "./WordBar";

interface RabiscoGameProps {
  session: SeatSession<RabiscoView, RabiscoClientMessage>;
  sketch: Sketch;
  title: string;
  onExit: () => void;
}

function play(view: RabiscoView, me: string) {
  for (const e of view.events) {
    if (e.t === "turn") sfx.page();
    else if (e.t === "hint") sfx.hint();
    else if (e.t === "solved") sfx.solved(e.p === me);
    else if (e.t === "wrong") (e.close ? sfx.close : sfx.guess)();
    else if (e.t === "end") sfx.reveal(e.solved > 0);
  }
}

/** Clicking anywhere else on the table doesn't take the focus out of the guess field. */
function keepFocus(e: MouseEvent) {
  if (!(e.target as HTMLElement).closest("input")) e.preventDefault();
}

export default function RabiscoGame({ session, sketch, title, onExit }: RabiscoGameProps) {
  const { view, me, send, emojis, serverNow } = session;
  const [tool, setTool] = useState(FIRST_TOOL);
  const keyboard = useKeyboardInset();
  useEventSounds(view, (v) => play(v, me));
  useEffect(() => sketch.connect((turn, op) => send({ type: "ink", turn, op })), [sketch, send]);
  // The keyboard of a phone covers the bottom: the table shrinks to what is left, from the top of the screen.
  useEffect(() => {
    if (keyboard > 0) window.scrollTo(0, 0);
  }, [keyboard]);
  if (!view) return null;

  const mine = view.drawerId === me;
  const seated = view.players.some((p) => p.id === me);
  const drawing = view.phase === "drawing";
  const drawer = view.players.find((p) => p.id === view.drawerId);
  const mySeat = view.standings?.find((s) => s.playerId === me);
  const end = view.phase === "game_over" && view.standings
    ? { rows: view.standings.map((s) => ({ id: s.playerId, name: s.name, detail: resultLabel(s), stats: standingLine(s), color: playerColor(view.players, s.playerId) })), chips: myChips(mySeat) }
    : null;
  const n = view.players.length;
  const table = { "--cols": Math.max(4, Math.min(5, n)), "--rows": Math.ceil(n / 5), "--pairs": Math.ceil(n / 2) } as CSSProperties;
  // The deck under the paper: tools for whoever draws, the field for whoever guesses, nothing for whoever only watches.
  const role = mine ? "draw" : seated ? "guess" : "watch";

  return (
    <GameFrame
      game="rabisco"
      session={session}
      title={title}
      onExit={onExit}
      status={statusOf(view, me)}
      myTurn={mine && (drawing || view.phase === "picking") && "Sua vez de desenhar!"}
      rules={RULES}
      errorLabels={RABISCO_ERROR_LABEL}
      end={end}
      leaveText="Se for a sua vez de desenhar, ela é pulada. Dá pra voltar pelo mesmo link."
      sfx={sfx}
    >
      <div className="rab-fit" style={{ bottom: Math.max(0, keyboard - 8) }}>
        <div className="rab-table" data-role={role} style={table} onMouseDown={keepFocus}>
          <WordBar view={view} me={me} serverNow={serverNow} onGiveUp={() => send({ type: "give_up" })} />
          <Paper sketch={sketch} tool={mine && drawing ? tool : null}>
            {view.phase === "picking" && (mine ? <PickWord view={view} onPick={(wordId) => send({ type: "pick", wordId })} /> : <Waiting name={drawer?.name ?? "Alguém"} />)}
            {view.phase === "turn_end" && <TurnNote view={view} />}
          </Paper>
          {role === "draw" && <Tools tool={tool} onTool={setTool} sketch={sketch} />}
          {role === "guess" && <GuessField view={view} me={me} onGuess={(text) => send({ type: "guess", text })} />}
          <Scores view={view} me={me} emojis={emojis} />
          <GuessList view={view} me={me} />
        </div>
      </div>
    </GameFrame>
  );
}
