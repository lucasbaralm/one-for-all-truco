"use client";

import { ReactNode, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

// Points (💀) going up: when the value increases, a red "+N" rises from the number and
// the number gives a little hop, which used to show up only as the number suddenly changing.
// With `from`, the number starts there and rises to the value after `delayMs` (round scoreboard).

export function ScoreDelta({
  value,
  from,
  delayMs = 700,
  tone = "bad",
  children,
}: {
  value: number;
  from?: number;
  delayMs?: number;
  /** "bad" (red, the default: skulls, cards in hand) or "good" (green: points you want to earn). */
  tone?: "bad" | "good";
  /** What to show in place of the number (receives the current value). Default: the number itself. */
  children?: (shown: number) => ReactNode;
}) {
  const [state, setState] = useState({ shown: from ?? value, delta: 0, key: 0 });

  // New value coming from outside (no pending `from`): hop and "+N" right away.
  const pendingFrom = from !== undefined && state.shown === from && value !== from;
  if (!pendingFrom && value !== state.shown) {
    setState({ shown: value, delta: value - state.shown, key: state.key + 1 });
  }

  // Round scoreboard: starts at the previous value and rises after a moment.
  useEffect(() => {
    if (!pendingFrom) return;
    const t = setTimeout(() => setState((s) => ({ shown: value, delta: value - s.shown, key: s.key + 1 })), delayMs);
    return () => clearTimeout(t);
  }, [pendingFrom, value, delayMs]);

  return (
    <span className="relative inline-block">
      <motion.span key={state.key} className="inline-block" initial={state.key ? { scale: 1.5 } : false} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 400, damping: 14 }}>
        {children ? children(state.shown) : state.shown}
      </motion.span>
      <AnimatePresence>
        {state.delta > 0 && (
          <motion.span
            key={state.key}
            className={`pointer-events-none absolute -top-3 left-full z-10 ml-0.5 whitespace-nowrap text-xs font-black [text-shadow:0_2px_6px_rgba(0,0,0,0.9)] sm:text-sm ${tone === "good" ? "text-emerald-300" : "text-red-400"}`}
            initial={{ opacity: 0, y: 4, scale: 0.6 }}
            animate={{ opacity: [0, 1, 1, 0], y: -14, scale: 1.2 }}
            transition={{ duration: 1.8, ease: "easeOut" }}
          >
            +{state.delta}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}
