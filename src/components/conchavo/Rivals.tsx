"use client";

import type { CSSProperties } from "react";
import { motion } from "framer-motion";
import { Bot, Eye, WifiOff } from "lucide-react";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";
import { Reactions } from "@/components/roomkit/GameFrame";
import type { ConchavoView } from "@/lib/conchavo/engine";
import { CHAR_INFO } from "@/lib/conchavo/labels";
import { playerColor } from "@/lib/playerColors";
import { CharCard, Coins, HiddenCard, charColor } from "./Cards";
import type { ConchavoSession } from "./ConchavoGame";
import { deciding, rivalsInOrder } from "./table";

type Rival = ConchavoView["players"][number];

export function Avatar({ p, className }: { p: Rival; className: string }) {
  if (!p.bot) return <PlayerAvatar avatarUrl={p.avatarUrl} name={p.name} className={className} />;
  return (
    <span className={`grid shrink-0 place-items-center rounded-full bg-emerald-500 text-emerald-950 ${className}`}>
      <Bot className="h-2/3 w-2/3" />
    </span>
  );
}

/** Still thinking. */
export const Dots = () => (
  <span className="cv-dots" role="img" aria-label="decidindo">
    <i />
    <i />
    <i />
  </span>
);

/** The others: coins, allies face down and the ones that already fell. While I pick a target, the valid ones are buttons. */
export function Rivals({ session, view, targets, onPick }: { session: ConchavoSession; view: ConchavoView; targets: readonly string[] | null; onPick: (id: string) => void }) {
  const rivals = rivalsInOrder(view, session.me);
  const waiting = deciding(view);
  const answering = view.step.k === "react" || view.step.k === "block";
  return (
    <div className="cv-rivals" style={{ "--n": rivals.length } as CSSProperties}>
      {rivals.map((p) => {
        const out = p.allies === 0;
        const aim = targets?.includes(p.id) ?? false;
        const peeks = view.peeks.filter((k) => k.of === p.id);
        const flags = `${out ? "is-out" : ""} ${aim ? "is-target" : ""} ${targets && !aim ? "is-off" : ""} ${waiting.includes(p.id) ? "is-thinking" : ""} ${view.pending?.target === p.id ? "is-aimed" : ""}`;
        return (
          <button
            key={p.id}
            type="button"
            disabled={!aim}
            onClick={() => onPick(p.id)}
            className={`cv-rival ${flags}`}
            style={{ "--p": playerColor(view.players, p.id) } as CSSProperties}
            aria-label={aim ? `Escolher ${p.name}` : p.name}
            data-rival={p.id}
            data-coins={p.coins}
            data-allies={p.allies}
            data-turn={view.turn === p.id && view.phase === "playing" ? "" : undefined}
          >
            <span className="cv-rival-head">
              <Avatar p={p} className="cv-avatar" />
              <span className="cv-name">
                {p.bot && <span className="cv-prefix">Robô </span>}
                {p.bot ? p.name.replace(/^Robô /, "") : p.name}
              </span>
              {!p.connected && !p.bot && <WifiOff className="h-3.5 w-3.5 shrink-0 text-red-300" aria-label="Desconectou" />}
              {out ? <span className="cv-out">fora</span> : <Coins n={p.coins} />}
              {answering && waiting.includes(p.id) && <Dots />}
            </span>
            <span className="cv-minis">
              {p.hand ? p.hand.map((c, i) => <CharCard key={`h${i}`} char={c} className="cv-mini" />) : Array.from({ length: p.allies }, (_, i) => <HiddenCard key={`b${i}`} className="cv-mini" />)}
              {p.lost.map((c, i) => (
                <motion.span key={`l${i}`} className="cv-fallen" initial={{ rotateY: 90, scale: 1.25 }} animate={{ rotateY: 0, scale: 1 }} transition={{ duration: 0.4 }}>
                  <CharCard char={c} className="cv-mini" />
                </motion.span>
              ))}
            </span>
            {peeks.map((k, i) => (
              <span key={i} className="cv-peek" style={charColor(k.char)} data-peek={k.char} title="Você espiou esta carta">
                <Eye className="h-3 w-3 shrink-0" /> <span className="truncate">{CHAR_INFO[k.char].name}</span>
              </span>
            ))}
            <Reactions session={session} of={p.id} />
          </button>
        );
      })}
    </div>
  );
}
