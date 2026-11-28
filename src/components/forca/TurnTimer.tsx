"use client";

import { useEffect, useRef, useState } from "react";
import { TIMING } from "@/lib/forca/timing";
import { sfx } from "./sfx";

// Bar with the time the person on turn still has. The deadline comes from the server (server clock,
// `serverNow()` converts the device clock): so the bar matches the automatic
// guess even with the device clock ahead or behind.

interface TurnTimerProps {
  /** When the turn ends (server clock, ms). */
  deadline: number;
  serverNow: () => number;
  /** Changes on every turn/play: restarts the countdown. */
  turnKey: string;
  /** It is my turn: in the last seconds it goes "tick". */
  mine: boolean;
  /** Total duration of the countdown (the guessing turn or the word choice). */
  totalMs?: number;
}

const WARN_S = 5;

export function TurnTimer({ deadline, serverNow, turnKey, mine, totalMs = TIMING.TURN_MS }: TurnTimerProps) {
  const [left, setLeft] = useState<number>(totalMs);
  const lastSecond = useRef<number | null>(null);

  useEffect(() => {
    lastSecond.current = null;
    const tick = () => {
      const ms = Math.max(0, Math.min(totalMs, deadline - serverNow()));
      setLeft(ms);
      const sec = Math.ceil(ms / 1000);
      if (mine && sec <= WARN_S && sec > 0 && lastSecond.current !== sec) {
        if (lastSecond.current !== null || sec < WARN_S) sfx.tick();
        lastSecond.current = sec;
      }
    };
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [deadline, serverNow, turnKey, mine, totalMs]);

  const sec = Math.ceil(left / 1000);
  const urgent = sec <= WARN_S;
  return (
    <div className="flex items-center gap-2" data-forca-timer="" data-seconds={sec}>
      <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full"
          style={{ width: `${(left / totalMs) * 100}%`, background: urgent ? "#f87171" : "#fbbf24", transition: "width 0.1s linear, background-color 0.2s" }}
        />
      </div>
      <span className={`w-6 text-right text-sm font-black tabular-nums ${urgent ? "text-red-300" : "text-zinc-300"}`}>{sec}</span>
    </div>
  );
}
