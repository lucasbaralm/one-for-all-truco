"use client";

import { useEffect, useRef, useState } from "react";
import { animate, motion } from "framer-motion";
import { Check, ChevronDown, ChevronUp, WifiOff } from "lucide-react";
import { Reactions } from "@/components/roomkit/GameFrame";
import { playerColor } from "@/lib/playerColors";
import type { TriviaView } from "@/lib/trivia/engine";
import { Face } from "./badges";
import { type Placed, places, placesBefore } from "./places";

type Player = TriviaView["players"][number];
type Session = Parameters<typeof Reactions>[0]["session"];
const number = (n: number) => n.toLocaleString("pt-BR");

/** A score that counts up to its new value. */
function Score({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const last = useRef(value);
  useEffect(() => {
    if (last.current === value) return;
    const run = animate(last.current, value, { duration: 0.9, delay: 0.5, ease: "easeOut", onUpdate: (v) => setShown(Math.round(v)) });
    last.current = value;
    return () => {
      run.stop();
      setShown(value);
    };
  }, [value]);
  return <span className="tabular-nums">{number(shown)}</span>;
}

/** The people of the match: a column beside the question, or a strip under it on narrow screens. */
export function People({ view, me, session }: { view: TriviaView; me: string; session: Session }) {
  const revealed = view.phase === "reveal" || view.phase === "ranking";
  return (
    <ul className="tv-people" aria-label="Placar">
      {places(view.players).map(({ player: p, place }) => (
        <motion.li
          key={p.id}
          layout
          transition={{ type: "spring", stiffness: 260, damping: 28 }}
          className={`tv-person ${p.id === me ? "is-me" : ""} ${p.connected ? "" : "is-gone"}`}
          data-player={p.id}
          data-score={p.score}
          data-answered={p.answered ? "" : undefined}
        >
          <span className="tv-place">{place}</span>
          <span className={`tv-face ${view.phase === "question" && p.answered ? "is-in" : ""}`}>
            <Face player={p} className="h-full w-full text-[0.7em]" />
            {view.phase === "question" && p.answered && (
              <motion.i initial={{ scale: 0 }} animate={{ scale: 1 }} title="Já respondeu">
                <Check className="h-full w-full" strokeWidth={4} />
              </motion.i>
            )}
            {!p.connected && (
              <i className="is-off" title="Fora da sala">
                <WifiOff className="h-full w-full" />
              </i>
            )}
          </span>
          <span className="tv-who">
            <span className="truncate" style={{ color: playerColor(view.players, p.id) }}>
              {p.id === me ? "Você" : p.bot ? p.name.replace(/^Robô /, "") : p.name}
            </span>
            {p.streak >= 2 && <em title={`${p.streak} acertos seguidos`}>🔥{p.streak}</em>}
          </span>
          <b className="tv-score">
            <Score value={p.score} />
          </b>
          {revealed && p.gain > 0 && (
            <motion.span key={`${view.no}`} className="tv-gain" initial={{ x: -46, y: 6, opacity: 0, scale: 1.3 }} animate={{ x: 0, y: 0, opacity: [0, 1, 1, 0], scale: 1 }} transition={{ duration: 1.7, times: [0, 0.2, 0.75, 1], delay: 0.15 }}>
              +{number(p.gain)}
            </motion.span>
          )}
          <Reactions session={session} of={p.id} />
        </motion.li>
      ))}
    </ul>
  );
}

function Move({ moved }: { moved: number }) {
  if (moved === 0) return <span className="tv-move" />;
  return (
    <span className={`tv-move ${moved > 0 ? "is-up" : "is-down"}`} aria-label={moved > 0 ? `subiu ${moved}` : `caiu ${-moved}`}>
      {moved > 0 ? <ChevronUp className="h-4 w-4" strokeWidth={3} /> : <ChevronDown className="h-4 w-4" strokeWidth={3} />}
      {Math.abs(moved)}
    </span>
  );
}

/** Between two questions: everybody goes from the old place to the new one. */
export function Ranking({ view, me, session }: { view: TriviaView; me: string; session: Session }) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), 450);
    return () => clearTimeout(t);
  }, []);
  const now = places(view.players);
  const rows: Placed<Player>[] = settled ? now : placesBefore(view.players);
  const top = Math.max(1, now[0]?.player.score ?? 1);
  return (
    <div className="tv-ranking" data-trivia-ranking={settled ? "settled" : "moving"}>
      <h2>Classificação</h2>
      <ol>
        {rows.map(({ player: p, place }) => {
          const score = settled ? p.score : p.score - p.gain;
          return (
            <motion.li key={p.id} layout transition={{ type: "spring", stiffness: 190, damping: 24 }} className={p.id === me ? "is-me" : ""} data-rank={place} data-player={p.id}>
              <span className="tv-place">{place}</span>
              <Face player={p} className="tv-row-face text-xs" />
              <span className="tv-bar">
                <span className="tv-fill" style={{ width: `${(score / top) * 100}%`, background: playerColor(view.players, p.id) }} />
                <span className="tv-label truncate">{p.id === me ? "Você" : p.name}</span>
              </span>
              <b className="tabular-nums">{number(score)}</b>
              <Move moved={settled ? now.find((x) => x.player.id === p.id)!.moved : 0} />
              <Reactions session={session} of={p.id} />
            </motion.li>
          );
        })}
      </ol>
    </div>
  );
}
