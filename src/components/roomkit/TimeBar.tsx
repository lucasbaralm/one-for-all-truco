"use client";

import { useEffect, useState } from "react";
import { kitSfx } from "./sfx";

/** Milliseconds left until `deadline` (server clock), refreshed 10 times a second. */
export function useTimeLeft(deadline: number, serverNow: () => number, active = true): number {
  const [left, setLeft] = useState(() => Math.max(0, deadline - serverNow()));
  useEffect(() => {
    if (!active) return;
    let last = -1;
    const tick = () => {
      const ms = Math.max(0, deadline - serverNow());
      if (ms !== last) setLeft(ms);
      last = ms;
    };
    const first = requestAnimationFrame(tick);
    const id = setInterval(tick, 100);
    return () => {
      cancelAnimationFrame(first);
      clearInterval(id);
    };
  }, [deadline, serverNow, active]);
  return left;
}

/** Bar with the seconds of the current decision. `ticking` = it is for me: the last seconds make a sound. */
export function TimeBar({ deadline, totalMs, serverNow, ticking = false, className = "" }: { deadline: number; totalMs: number; serverNow: () => number; ticking?: boolean; className?: string }) {
  const left = Math.min(totalMs, useTimeLeft(deadline, serverNow));
  const sec = Math.ceil(left / 1000);
  const urgent = sec <= Math.min(10, totalMs / 3000);
  useEffect(() => {
    if (ticking && sec > 0 && sec <= 5) kitSfx.tick();
  }, [ticking, sec]);
  return (
    <div className={`flex items-center gap-2 ${className}`} data-kit-timer="" data-seconds={sec}>
      <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-white/15">
        <div className="h-full rounded-full" style={{ width: `${(left / totalMs) * 100}%`, background: urgent ? "#f87171" : "#fbbf24", transition: "width 0.1s linear, background-color 0.2s" }} />
      </div>
      <span className={`w-7 text-right text-sm font-black tabular-nums ${urgent ? "text-red-300" : "text-zinc-200"}`}>{sec}</span>
    </div>
  );
}
