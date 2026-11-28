"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Eye } from "lucide-react";
import { isFilled } from "@/lib/adedonha/categories";
import type { AdedonhaView } from "@/lib/adedonha/engine";
import { TIMING, writingMs } from "@/lib/adedonha/timing";
import { AnswerForm, StopButton } from "./AnswerForm";
import { LetterTile } from "./LetterTile";
import { TimerBar } from "./TimerBar";
import { sfx } from "./sfx";
import type { AdedonhaSession } from "./useAdedonhaSession";
import { keepVisible, useKeyboardInset } from "./useKeyboardInset";

// The writing screen (draw, writing and the grace window after STOP): letter and timer on top, the
// form in the middle (it scrolls), the STOP button at the bottom. The parent remounts it on every
// round (key), so the drafts start from what the server kept (a reload restores them).

interface WritingPanelProps {
  session: AdedonhaSession;
  view: AdedonhaView;
  seated: boolean;
  /** Letters the draw roulette shows. */
  pool: string;
  stopperName: string | null;
}

/** After sending STOP, ignore another one until the server answers (a double tap isn't an error). */
const STOP_LOCK_MS = 1200;

export function WritingPanel({ session, view, seated, pool, stopperName }: WritingPanelProps) {
  const { send } = session;
  const round = view.roundNo;
  const phase = view.phase;
  const open = phase === "writing";
  const [drafts, setDrafts] = useState<Record<string, string>>(() => view.myAnswers ?? {});
  const draftsRef = useRef(drafts);
  const sentRef = useRef(JSON.stringify(view.myAnswers ?? {}));
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopAt = useRef(0);
  const inset = useKeyboardInset();

  /** Sends the drafts now (if they changed since the last send). */
  const flush = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const json = JSON.stringify(draftsRef.current);
    if (json === sentRef.current) return;
    sentRef.current = json;
    send({ type: "answers", round, answers: draftsRef.current });
  }, [send, round]);

  // STOP or time up: whatever is still waiting for the debounce goes right away (the grace window takes it).
  useEffect(() => {
    if (phase === "stopping") flush();
  }, [phase, flush]);

  // Back from a dropped connection: a send that was in flight may be lost, so the whole draft goes again.
  const lastStatus = useRef(session.status);
  useEffect(() => {
    const was = lastStatus.current;
    lastStatus.current = session.status;
    if (session.status === "open" && was !== "open" && (phase === "writing" || phase === "stopping")) {
      sentRef.current = "";
      flush();
    }
  }, [session.status, phase, flush]);

  useEffect(() => {
    const timer = timerRef;
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const change = (id: string, value: string) => {
    const next = { ...draftsRef.current, [id]: value };
    draftsRef.current = next;
    setDrafts(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flush, TIMING.ANSWER_DEBOUNCE_MS);
  };

  const filled = view.categories.filter((c) => isFilled(drafts[c.id])).length;
  const total = view.categories.length;

  const stop = () => {
    sfx.unlock();
    if (!open || filled < total || Date.now() - stopAt.current < STOP_LOCK_MS) return;
    stopAt.current = Date.now();
    // The latest answers first: the server checks STOP against ITS copy (messages arrive in order).
    flush();
    send({ type: "stop", round });
  };

  const onFocusField = (el: HTMLInputElement) => {
    // Once now, and again after the keyboard finished opening.
    keepVisible(el);
    setTimeout(() => keepVisible(el), 320);
  };

  const stoppedText = view.stopReason === "time" ? "Tempo esgotado" : `STOP! (${stopperName ?? "alguém"})`;

  return (
    <div className="ade-main" data-adedonha-writing={phase}>
      <div className="ade-top">
        <LetterTile letter={view.letter} drawing={phase === "drawing"} pool={pool} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-xs font-black uppercase tracking-widest text-zinc-400" data-adedonha-round="">
              Rodada {view.roundNo}/{view.rounds}
            </p>
            {seated && (
              <p className="truncate text-xs font-bold text-zinc-300" data-adedonha-filled={filled}>
                {filled}/{total} preenchidas
              </p>
            )}
          </div>
          {phase === "writing" ? (
            <TimerBar deadline={view.deadline} serverNow={session.serverNow} totalMs={writingMs(view.settings.seconds)} phaseKey={`w-${view.gameNumber}-${round}`} tick={seated} />
          ) : phase === "drawing" ? (
            <p className="text-sm font-black text-cyan-200">Sorteando a letra…</p>
          ) : (
            <p className="text-sm font-black text-red-300">Respostas travando…</p>
          )}
        </div>
      </div>

      <div className="ade-scroll" style={inset ? { paddingBottom: inset + 12 } : undefined}>
        {seated ? (
          <AnswerForm categories={view.categories} letter={view.letter} values={drafts} locked={!open} onChange={change} onBlur={flush} onFocusField={onFocusField} />
        ) : (
          <div className="space-y-3">
            <p className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/50 p-3 text-sm text-zinc-300">
              <Eye className="h-4 w-4 shrink-0" /> Você está assistindo. As respostas aparecem na conferência.
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {view.categories.map((c) => (
                <li key={c.id} className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-bold text-zinc-200">
                  {c.label}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="ade-bottom">
        <AnimatePresence mode="wait" initial={false}>
          {phase === "stopping" ? (
            <motion.div
              key="stopped"
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
              transition={{ type: "spring", stiffness: 380, damping: 16 }}
              className={`flex h-14 w-full max-w-md items-center justify-center rounded-2xl text-2xl font-black italic ${view.stopReason === "time" ? "bg-amber-500/25 text-amber-200" : "bg-red-600/90 text-white"}`}
              data-adedonha-stopped={view.stopReason ?? ""}
            >
              {stoppedText}
            </motion.div>
          ) : seated ? (
            <motion.div key="stop" className="flex w-full justify-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.15 } }}>
              <StopButton filled={filled} total={total} open={open} onStop={stop} />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}
