"use client";

import { useEffect, useRef, useState } from "react";
import { sfx } from "./sfx";

// Countdown bar of the current phase (writing, review, results). The deadline comes from the server
// (server clock; `serverNow()` converts the device clock), so the bar matches what the server does
// even with the device clock ahead or behind.

interface TimerBarProps {
  /** When the phase ends (server clock, ms). */
  deadline: number;
  serverNow: () => number;
  /** Full length of the countdown (the bar starts full). */
  totalMs: number;
  /** Changes on every new phase: restarts the countdown. */
  phaseKey: string;
  /** Ticks in the last seconds. */
  tick?: boolean;
  /** Text before the seconds ("Próxima rodada em"). */
  label?: string;
}

const WARN_S = 5;

export function TimerBar({ deadline, serverNow, totalMs, phaseKey, tick = false, label }: TimerBarProps) {
  const [left, setLeft] = useState<number>(totalMs);
  const lastSecond = useRef<number | null>(null);

  useEffect(() => {
    lastSecond.current = null;
    const update = () => {
      const ms = Math.max(0, Math.min(totalMs, deadline - serverNow()));
      setLeft(ms);
      const sec = Math.ceil(ms / 1000);
      if (tick && sec <= WARN_S && sec > 0 && lastSecond.current !== sec) {
        if (lastSecond.current !== null || sec < WARN_S) sfx.tick();
        lastSecond.current = sec;
      }
    };
    update();
    const id = setInterval(update, 100);
    return () => clearInterval(id);
  }, [deadline, serverNow, phaseKey, tick, totalMs]);

  const sec = Math.ceil(left / 1000);
  const urgent = sec <= WARN_S;
  return (
    <div className="flex min-w-0 items-center gap-2" data-adedonha-timer="" data-seconds={sec}>
      {label && <span className="shrink-0 text-xs font-bold text-zinc-400">{label}</span>}
      <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full"
          style={{ width: `${totalMs > 0 ? (left / totalMs) * 100 : 0}%`, background: urgent ? "#f87171" : "#22d3ee", transition: "width 0.1s linear, background-color 0.2s" }}
        />
      </div>
      <span className={`w-8 shrink-0 text-right text-sm font-black tabular-nums ${urgent ? "text-red-300" : "text-zinc-200"}`}>{sec}s</span>
    </div>
  );
}
