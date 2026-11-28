"use client";

import { useEffect } from "react";

// "It's your turn" outside the tab: with the tab in the background nobody sees the game, so
// the tab title alternates between the alert and the normal name until the person comes back.

/** Tab title at an instant of the blinking (pure, so it can be tested). */
export function alertTitle(base: string, message: string, on: boolean): string {
  return on ? `🔔 ${message} · ${base}` : base;
}

const BLINK_MS = 1000;

/**
 * `active` = "something is waiting for you right now". The title only blinks if the tab
 * is hidden, and goes back to normal when the person returns to the tab or when
 * `active` ends.
 */
export function useTurnAlert(active: boolean, message: string) {
  useEffect(() => {
    if (!active) return;
    const base = document.title;
    let on = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
      document.title = base;
    };
    const sync = () => {
      if (document.hidden) {
        if (timer) return;
        on = true;
        document.title = alertTitle(base, message, on);
        timer = setInterval(() => {
          on = !on;
          document.title = alertTitle(base, message, on);
        }, BLINK_MS);
      } else {
        stop();
      }
    };

    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      stop();
    };
  }, [active, message]);
}
