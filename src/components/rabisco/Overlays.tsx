"use client";

import { motion } from "framer-motion";
import type { RabiscoView } from "@/lib/rabisco/engine";
import { LEVEL_LABEL } from "@/lib/rabisco/labels";
import { playerColor } from "@/lib/playerColors";
import { endTitle } from "./status";

// What covers the paper between one drawing and the next. No exit animations: whoever draws depends on these buttons.

/** The three words to choose from. */
export function PickWord({ view, onPick }: { view: RabiscoView; onPick: (wordId: number) => void }) {
  return (
    <div className="rab-cover">
      <p className="rab-hand text-[clamp(1rem,5cqw,1.6rem)] font-black text-[#5b3a1e]">O que você vai desenhar?</p>
      <div className="flex w-full flex-col items-center gap-[2cqh]">
        {view.card?.map((w, i) => (
          <motion.button
            key={w.id}
            type="button"
            onClick={() => onPick(w.id)}
            className={`rab-pick rab-pick-${w.level}`}
            initial={{ y: 14, opacity: 0, rotate: 0 }}
            animate={{ y: 0, opacity: 1, rotate: [-0.8, 0.7, -0.4][i] }}
            transition={{ delay: i * 0.07, duration: 0.2 }}
            whileTap={{ scale: 0.97 }}
            data-rab-pick={w.id}
          >
            <span className="min-w-0 flex-1 text-left leading-tight">{w.text}</span>
            <span className="rab-pick-level">
              {LEVEL_LABEL[w.level]}
              <small>até {w.worth} pts</small>
            </span>
          </motion.button>
        ))}
      </div>
    </div>
  );
}

/** The others wait. */
export function Waiting({ name }: { name: string }) {
  return (
    <div className="rab-cover" data-rab-waiting="">
      <motion.span className="text-[clamp(2.5rem,14cqw,5rem)] leading-none" animate={{ rotate: [-14, 10, -14], x: [-10, 12, -10] }} transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}>
        ✏️
      </motion.span>
      <p className="rab-hand text-center text-[clamp(1rem,5cqw,1.6rem)] font-black text-[#5b3a1e]">{name} está escolhendo...</p>
    </div>
  );
}

/** The end of a drawing: the word and who scored, on a note over the paper (the drawing stays in sight). */
export function TurnNote({ view }: { view: RabiscoView }) {
  const nameOf = (id: string) => view.players.find((p) => p.id === id)?.name ?? id;
  const gains = [...view.solves.map((s) => ({ id: s.p, points: s.points, drew: false })), ...(view.drawerPoints > 0 && view.drawerId ? [{ id: view.drawerId, points: view.drawerPoints, drew: true }] : [])];
  return (
    <motion.div className="rab-note" initial={{ y: 30, opacity: 0, rotate: -2 }} animate={{ y: 0, opacity: 1, rotate: -0.6 }} transition={{ type: "spring", stiffness: 260, damping: 22 }} data-rab-note="">
      <p className="text-[clamp(0.7rem,3cqw,0.95rem)] font-bold text-[#8a5a2b]">{endTitle(view)}</p>
      {view.word && (
        <p className="rab-hand text-[clamp(1.1rem,6cqw,2.2rem)] font-black leading-tight text-[#1c1917]" data-rab-reveal="">
          {view.word.text}
        </p>
      )}
      {gains.length > 0 && (
        <div className="mt-1 flex flex-wrap justify-center gap-1">
          {gains.map((g) => (
            <span key={g.id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-black/10 px-2 py-0.5 text-xs font-bold text-[#1c1917]" data-rab-gain={g.id}>
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: playerColor(view.players, g.id) }} />
              <span className="truncate">{g.drew ? "✏️ " : ""}{nameOf(g.id)}</span> <b className="text-emerald-700">+{g.points}</b>
            </span>
          ))}
        </div>
      )}
    </motion.div>
  );
}
