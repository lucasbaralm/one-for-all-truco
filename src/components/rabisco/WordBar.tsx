"use client";

import { type CSSProperties, useEffect, useState } from "react";
import { Flag } from "lucide-react";
import { TimeBar } from "@/components/roomkit/TimeBar";
import type { RabiscoView } from "@/lib/rabisco/engine";
import { LEVEL_LABEL } from "@/lib/rabisco/labels";
import { TIMING } from "@/lib/rabisco/timing";

/** From here on, a phrase takes two lines on a phone. */
const LONG = 20;

/** The letters, grouped by word (a word never breaks in the middle). */
function Letters({ pattern, open }: { pattern: (string | null)[]; open: boolean }) {
  const words: { at: number; ch: string | null }[][] = [[]];
  pattern.forEach((ch, at) => (ch === " " ? words.push([]) : words.at(-1)!.push({ at, ch })));
  const letters = pattern.filter((ch) => ch === null || /[\p{L}\p{N}]/u.test(ch)).length;
  return (
    <p
      className={`rab-letters ${pattern.length > LONG ? "rab-letters-long" : ""}`}
      style={{ "--n": pattern.length } as CSSProperties}
      aria-label={open ? pattern.join("") : `${letters} letras: ${pattern.map((ch) => ch ?? "_").join("")}`}
      data-rab-word={pattern.map((ch) => ch ?? "_").join("")}
    >
      {words.map((word, w) => (
        <span key={w} className="rab-word" aria-hidden>
          {word.map(({ at, ch }) =>
            ch !== null && !/[\p{L}\p{N}]/u.test(ch) ? (
              <span key={at} className="rab-mark">{ch}</span>
            ) : (
              <span key={at} className={`rab-letter ${ch === null ? "" : "rab-letter-open"}`}>{ch}</span>
            ),
          )}
        </span>
      ))}
    </p>
  );
}

/** Two taps: giving up by accident would throw the drawing away. */
function GiveUp({ onGiveUp }: { onGiveUp: () => void }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 3000);
    return () => clearTimeout(t);
  }, [sure]);
  return (
    <button type="button" onClick={() => (sure ? onGiveUp() : setSure(true))} className={`rab-chip ${sure ? "bg-red-600 text-white" : "bg-white/15 text-white hover:bg-white/25"}`} data-rab-giveup="">
      <Flag className="h-3 w-3" /> {sure ? "Tem certeza?" : "Desistir"}
    </button>
  );
}

/** Over the paper: the word (or its boxes), the time and which drawing this is. */
export function WordBar({ view, me, serverNow, onGiveUp }: { view: RabiscoView; me: string; serverNow: () => number; onGiveUp: () => void }) {
  const drawing = view.phase === "drawing";
  const mine = view.drawerId === me;
  const round = Math.ceil(view.turnNo / Math.max(1, view.players.length));
  return (
    <div className="rab-bar">
      <div className="rab-bar-word">
        {view.pattern.length > 0 ? <Letters pattern={view.pattern} open={!!view.word} /> : <p className="rab-round">{view.phase === "picking" ? `Volta ${round} de ${view.rounds}` : "Sem palavra"}</p>}
      </div>
      <div className="flex h-6 items-center gap-2">
        <span className="rab-chip bg-white/15 text-white" data-rab-turn={view.turnNo}>
          {view.turnNo}/{view.totalTurns}
        </span>
        {drawing || view.phase === "picking" ? (
          <TimeBar key={view.phase} className="min-w-0 flex-1" deadline={view.deadline} totalMs={drawing ? view.seconds * 1000 : TIMING.PICK_MS} serverNow={serverNow} ticking={mine || (drawing && !view.word)} />
        ) : (
          <span className="flex-1" />
        )}
        {drawing && mine ? (
          <GiveUp onGiveUp={onGiveUp} />
        ) : (
          view.level && <span className={`rab-chip rab-level-${view.level}`} data-rab-level={view.level}>{LEVEL_LABEL[view.level]}</span>
        )}
      </div>
    </div>
  );
}
