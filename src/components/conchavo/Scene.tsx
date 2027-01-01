"use client";

import { motion } from "framer-motion";
import { Check, Layers } from "lucide-react";
import { ACTIONS } from "@/lib/conchavo/cards";
import type { ConchavoView } from "@/lib/conchavo/engine";
import { describeConchavoEvents } from "@/lib/conchavo/feed";
import { ACTION_INFO } from "@/lib/conchavo/labels";
import { CharCard } from "./Cards";
import { Avatar, Dots } from "./Rivals";
import { answers, evidence, storyOf } from "./table";

/** The sheet in the middle of the table: what is being told right now, by whom, and who still has to answer. */
export function Scene({ view, me, feed }: { view: ConchavoView; me: string; feed: readonly { id: number; text: string }[] }) {
  const { step, pending } = view;
  const blocked = step.k === "block" ? pending?.block : null;
  const action = pending && view.phase === "playing" ? pending.action : null;
  const char = blocked?.char ?? (action ? ACTIONS[action].char : null);
  // On my turn the panel holds my buttons, so the story so far is told here.
  const mine = step.k === "action" && view.turn === me && view.phase === "playing";
  let news: { text: string }[] = [];
  if (mine) news = feed.slice(-6);
  else if (step.k === "action" || view.phase === "game_over") news = describeConchavoEvents(view, view.events, { me }).slice(-3);
  const told = answers(view);
  const hint = deciding(view, me) ? evidence(view) : null;
  const teller = view.players.find((p) => p.id === (blocked?.by ?? (action ? pending!.actor : view.phase === "game_over" ? view.winnerId : view.turn)));

  return (
    <section className="cv-scene" data-scene={view.phase === "game_over" ? "over" : step.k} aria-live="polite">
      <Backdrop />
      <motion.div key={`${view.eventSeq}:${step.k}`} className="cv-scene-in" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
        {char ? (
          <CharCard char={char} className="cv-scene-card" />
        ) : action ? (
          <span className="cv-scene-icon">{ACTION_INFO[action].icon}</span>
        ) : (
          teller && <Avatar p={teller} className="cv-scene-avatar" />
        )}
        <div className="cv-scene-text">
          <p className="cv-story" data-story="">
            {storyOf(view, me)}
          </p>
          {blocked && action && <p className="cv-under">pra parar: {ACTION_INFO[action].icon} {ACTION_INFO[action].name}</p>}
          {news.map((n, i) => (
            <p key={i} className="cv-news">
              {n.text}
            </p>
          ))}
          {hint && <p className="cv-hint" data-evidence="">{hint}</p>}
          {told.length > 0 && (
            <ul className="cv-told">
              {told.map((a) => {
                const p = view.players.find((x) => x.id === a.id)!;
                return (
                  <li key={a.id} className={a.thinking ? "is-thinking" : ""} data-answer={a.id} data-thinking={a.thinking ? "" : undefined}>
                    <span className="truncate">{a.id === me ? "Você" : p.name}</span>
                    {a.thinking ? <Dots /> : <Check className="h-3.5 w-3.5 shrink-0" aria-label="deixou passar" />}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </motion.div>
      <span className="cv-deck" title="Cartas no baralho">
        <Layers className="h-3.5 w-3.5" /> {view.deckCount}
      </span>
    </section>
  );
}

const FLAGS = ["#d9480f", "#9c36b5", "#2b8a3e", "#a61e4d", "#0b7285", "#364fc7"];
/** The paper of the scene: party flags above and the town below. */
function Backdrop() {
  return (
    <>
      <svg className="cv-flags" aria-hidden width="100%" height="30">
        <defs>
          <pattern id="cv-flags" width="168" height="30" patternUnits="userSpaceOnUse">
            <path d="M0 3H168" stroke="#1c1410" strokeWidth="2" />
            {FLAGS.map((c, i) => (
              <path key={c} d={`M${i * 28 + 5} 3h18v21l-9-7-9 7z`} fill={c} stroke="#1c1410" strokeWidth="1.6" />
            ))}
          </pattern>
        </defs>
        <rect width="100%" height="30" fill="url(#cv-flags)" />
      </svg>
      <svg className="cv-town" aria-hidden viewBox="0 0 800 110" preserveAspectRatio="xMidYMax slice">
        <path fill="#1c1410" d="M0 110V84q90-26 180-8t170-4 170 6 280-8v40zM70 78V48l22-18 22 18v30zM122 78V54h50v24zM118 56l8-14h42l8 14zM330 74V34l18-22 18 22v40zM347 14V2h3v12zM342 5h13v3h-13zM366 74V46h52v28zM362 48l8-14h44l8 14zM560 78V52h46v26zM556 54l8-13h38l8 13zM612 78V44l20-16 20 16v34zM232 76V44q0-6 5-6t5 6v32zM242 66v-7h7v-9q0-3 3-3t3 3v16zM232 60h-7v-9q0-3-3-3t-3 3v16h13zM716 74V34q0-7 6-7t6 7v40zM728 62v-8h8V44q0-4 3-4t3 4v18zM716 56h-8V46q0-4-3-4t-3 4v17h14z" />
        <path fill="#f5e8ca" d="M86 78V60h12v18zM134 78V64h9v14zM152 62h10v9h-10zM342 74V54q6-8 12 0v20zM378 52h9v9h-9zM396 52h9v9h-9zM574 78V62h10v16zM626 78V56h12v22z" />
      </svg>
    </>
  );
}

/** Is it me who has to answer? (the evidence only helps whoever decides) */
const deciding = (view: ConchavoView, me: string) => (view.step.k === "react" || view.step.k === "block") && view.step.waiting.includes(me);
