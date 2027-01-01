"use client";

import { Check } from "lucide-react";
import { motion } from "framer-motion";
import { TimeBar } from "@/components/roomkit/TimeBar";
import { type MinigolfeView, TIMING, UNFINISHED, byResult, parOf, totalOf } from "@/lib/minigolfe/engine";
import { againstPar, shortName } from "@/lib/minigolfe/feed";
import { holeOf } from "@/lib/minigolfe/holes";
import { playerColor } from "@/lib/playerColors";

/** Under the par, on it, over it, or not finished. */
const mark = (strokes: number, par: number) => (strokes >= UNFINISHED ? "bad" : strokes < par ? "good" : strokes === par ? "even" : "over");

/** The paper scorecard between the holes (and behind the end panel). */
export function Scorecard({ view, me, clock, onReady }: { view: MinigolfeView; me: string; clock: () => number; onReady: () => void }) {
  const played = view.players[0]?.card.length ?? 0;
  const par = parOf(view.course, played);
  const rows = view.players.map((p) => ({ p, strokes: totalOf(p), won: p.won })).sort(byResult);
  const mine = view.players.find((p) => p.id === me);
  const last = played === view.course.length;
  const hole = holeOf(view.course[view.hole]);
  const best = Math.min(...view.players.map((p) => p.card[view.hole] ?? UNFINISHED));
  const winners = view.players.filter((p) => p.card[view.hole] === best);
  const summary = best >= UNFINISHED ? "Ninguém fechou este buraco" : winners.length === 1 ? `${winners[0].id === me ? "Você ganhou" : `${winners[0].name} ganhou`} o buraco` : "Buraco dividido";

  return (
    <div className="golf-card-back" data-golf-card={played}>
      <motion.div className="golf-card" initial={{ y: 30, opacity: 0, rotate: -1.5 }} animate={{ y: 0, opacity: 1, rotate: 0 }} transition={{ duration: 0.3 }}>
        <p className="text-xs font-black uppercase tracking-widest text-[#4f7a2f]">
          Buraco {view.hole + 1} de {view.course.length} · {hole.name}
        </p>
        <p className="mb-2 text-lg font-black leading-tight">{summary}</p>
        <table className="golf-table">
          <thead>
            <tr>
              <th className="text-left">Jogador</th>
              {view.course.map((id, i) => (
                <th key={id} data-now={i === view.hole ? "" : undefined}>
                  {i + 1}
                </th>
              ))}
              <th>Total</th>
            </tr>
            <tr className="golf-par">
              <th className="text-left">Par</th>
              {view.course.map((id, i) => (
                <th key={id} data-now={i === view.hole ? "" : undefined}>
                  {holeOf(id).par}
                </th>
              ))}
              <th>{par}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, strokes }) => (
              <tr key={p.id} data-golf-row={p.id} data-total={strokes} data-me={p.id === me ? "" : undefined}>
                <td className="golf-who">
                  <span className="golf-dot" style={{ background: playerColor(view.players, p.id) }} />
                  <span className="truncate">{shortName(p)}</span>
                  {view.phase === "card" && p.ready && <Check className="h-3.5 w-3.5 shrink-0 text-[#2f9e44]" aria-label="pronto" />}
                </td>
                {view.course.map((id, i) => (
                  <td key={id} data-now={i === view.hole ? "" : undefined}>
                    {p.card[i] === undefined ? <span className="opacity-30">·</span> : <span className={`golf-mark golf-${mark(p.card[i], holeOf(id).par)}`}>{p.card[i]}</span>}
                  </td>
                ))}
                <td className="font-black">
                  {strokes} <small className="golf-diff">{againstPar(strokes, par)}</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {view.phase === "card" && (
          <div className="mt-3 flex items-center gap-3">
            <TimeBar deadline={view.deadline} totalMs={last ? TIMING.LAST_CARD_MS : TIMING.CARD_MS} serverNow={clock} className="golf-card-time min-w-0 flex-1" />
            {mine && (
              <button type="button" onClick={onReady} disabled={mine.ready} className="golf-next" data-golf-ready="">
                {mine.ready ? "Esperando os outros…" : last ? "Ver o resultado" : "Próximo buraco"}
              </button>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}
