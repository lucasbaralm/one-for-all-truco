"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { type SinucaView, TIMING } from "@/lib/sinuca/engine";
import { type Film, type Scene, lengthOf, sceneAt, shoot, still } from "@/lib/sinuca/film";
import { MAX_SPEED, type Table } from "@/lib/sinuca/physics";
import { sfx } from "./sfx";

// Shows on this screen what the server already decided. The state that arrives has the table as it ENDED; until the film of
// the shot is over the screen must not tell anybody the result (balls left, status line, history).

const keyOf = (view: SinucaView) => (view.replay ? `${view.gameNumber}-${view.replay.no}` : null);
/** The film ends a hair after the server is ready for the next shot, never before. */
const MARGIN_MS = 40;

/** true while the balls are still rolling. `table` = the one at rest, with the cue ball where I am holding it. */
export function usePlayback(view: SinucaView, table: Table, serverNow: () => number, draw: (scene: Scene) => void): boolean {
  const key = keyOf(view);
  // Whatever was already on the table when I arrived (a reload in the middle of a shot) is not played again.
  const [seen, setSeen] = useState(key);
  const moving = key !== null && key !== seen;

  const show = useEffectEvent(draw);
  const rest = useEffectEvent(() => draw(still(table)));
  const film = useEffectEvent(() => (view.replay ? shoot(view.replay) : null));
  const at = useEffectEvent((f: Film, t: number) => sceneAt(f, view.table, t));
  const now = useEffectEvent(serverNow);

  useEffect(() => {
    if (!moving) rest();
  }, [moving, table]);

  // What happened makes its sound when everybody sees it: at the end of the film, or right away without one.
  const settled = moving ? null : view.eventSeq;
  const [first] = useState(view.eventSeq);
  const announce = useEffectEvent(() => {
    if (view.events.some((e) => e.t === "foul")) sfx.foul();
    else if (view.events.some((e) => e.t === "groups")) sfx.groups();
  });
  useEffect(() => {
    if (settled !== null && settled !== first) announce();
  }, [settled, first]);

  useEffect(() => {
    if (!moving || key === null) return;
    const reel = film();
    if (!reel) return;
    const start = now();
    let heard = 0;
    let hit = false;
    let frame = 0;
    /** false = it is over. */
    const advance = (): boolean => {
      const t = now() - start;
      show(at(reel, t));
      const roll = t - TIMING.STROKE_MS;
      if (!hit && roll >= 0) {
        hit = true;
        sfx.cue(reel.speed / MAX_SPEED);
      }
      // Of everything that touched since the last picture, only the loudest of each kind.
      const loudest = new Map<string, Film["knocks"][number]>();
      while (heard < reel.knocks.length && reel.knocks[heard].ms <= roll) {
        const k = reel.knocks[heard++];
        if (k.speed > (loudest.get(k.what)?.speed ?? 25)) loudest.set(k.what, k);
      }
      loudest.forEach((k) => sfx.knock(k));
      if (t < lengthOf(reel) + MARGIN_MS) return true;
      setSeen(key);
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

  return moving;
}
