"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type { BotaoView } from "@/lib/botao/engine";
import { type Scene, lengthOf, sceneAt, shoot, still } from "@/lib/botao/film";
import type { SideId } from "@/lib/botao/physics";
import { sfx } from "./sfx";

// Shows on this screen what the server already decided. The state that arrives has the table as it ENDED; until the film of
// the flick is over the screen must not tell anybody the result (score, status line, history).

const keyOf = (view: BotaoView) => (view.replay ? `${view.gameNumber}-${view.replay.no}` : null);
/** The film ends a hair after the server is ready for the next flick, never before. */
const MARGIN_MS = 40;

export interface Playback {
  /** The table is still moving (or celebrating). */
  moving: boolean;
  /** The ball went in and everybody already saw it: the side that scored. */
  cheer: SideId | null;
}

export function usePlayback(view: BotaoView, serverNow: () => number, draw: (scene: Scene) => void): Playback {
  const key = keyOf(view);
  // Whatever was already on the table when I arrived (a reload in the middle of a flick) is not played again.
  const [seen, setSeen] = useState(key);
  const [cheer, setCheer] = useState<{ key: string; side: SideId } | null>(null);
  const moving = key !== null && key !== seen;

  const show = useEffectEvent(draw);
  const rest = useEffectEvent(() => draw(still(view.table)));
  const film = useEffectEvent(() => (view.replay ? shoot(view.replay) : null));
  const at = useEffectEvent((f: ReturnType<typeof shoot>, t: number) => sceneAt(f, view.table, t));
  const now = useEffectEvent(serverNow);
  const finish = useEffectEvent(() => view.events.some((e) => e.t === "foul") && sfx.whistle());

  useEffect(() => {
    if (!moving) rest();
  }, [moving, view.table]);

  useEffect(() => {
    if (!moving || key === null) return;
    const reel = film();
    if (!reel) return;
    const start = now();
    let heard = 0;
    let cheered = false;
    let frame = 0;
    sfx.flick();
    /** false = it is over. */
    const advance = (): boolean => {
      const t = now() - start;
      show(at(reel, t));
      let loudest = 0;
      while (heard < reel.knocks.length && reel.knocks[heard].ms <= t) loudest = Math.max(loudest, reel.knocks[heard++].speed);
      if (loudest > 0) sfx.knock(loudest);
      if (reel.goal && !cheered && t >= reel.ms) {
        cheered = true;
        setCheer({ key, side: reel.goal });
      }
      if (t < lengthOf(reel) + MARGIN_MS) return true;
      setSeen(key);
      finish();
      return false;
    };
    const step = () => {
      if (advance()) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    // A tab in the background gets no animation frames: the film still has to end there.
    const background = setInterval(() => {
      if (document.hidden) advance();
    }, 500);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(background);
    };
  }, [moving, key]);

  return { moving, cheer: moving && cheer?.key === key ? cheer.side : null };
}
