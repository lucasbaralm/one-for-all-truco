"use client";

import { useEffect, useState } from "react";
import { TIMING, type VinteumView } from "@/lib/vinteum/engine";

/**
 * The server settles the whole round at once; the screen opens the house's cards one by one and only then tells who won.
 * `shown` = cards already face up; `done` = the results can appear. Measured on the server clock, so a reload lands on the
 * same card as everybody else.
 */
export function useHouseReveal(view: VinteumView, serverNow: () => number): { shown: number; done: boolean } {
  const { phase, eventSeq, deadline } = view;
  const count = view.house.length;
  const [seen, setSeen] = useState({ seq: -1, shown: 1, done: false });

  useEffect(() => {
    if (phase !== "result") return;
    const opening = (count - 1) * TIMING.HOUSE_CARD_MS;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const look = () => {
      const passed = opening + TIMING.RESULT_MS - (deadline - serverNow());
      const shown = Math.max(1, Math.min(count, 1 + Math.floor(passed / TIMING.HOUSE_CARD_MS)));
      // The last card takes a moment to turn before the results.
      const done = passed >= opening + TIMING.HOUSE_CARD_MS * 0.6;
      setSeen((s) => (s.seq === eventSeq && s.shown === shown && s.done === done ? s : { seq: eventSeq, shown, done }));
      timer = done ? null : setTimeout(look, 60);
    };
    timer = setTimeout(look, 0);
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [phase, eventSeq, deadline, count, serverNow]);

  if (phase === "game_over") return { shown: count, done: true };
  if (phase !== "result") return { shown: 1, done: false };
  return seen.seq === eventSeq ? { shown: seen.shown, done: seen.done } : { shown: 1, done: false };
}
