// The hole's clock on the screen. The pinwheel, the gates and every ball are drawn from it, so it has to be smooth: the
// messages take more or less time to arrive, and the balls must not jump with each one.
//
// The best estimate is the message that travelled fastest (it puts the server clock furthest ahead). `read` runs at the
// server's pace and slides to that estimate instead of jumping.

export interface GolfClock {
  /** A message with the server clock has just arrived. */
  heard: (server: number, rate: number, local: number) => void;
  /** The server clock now, for drawing. */
  read: (local: number) => number;
}

const JUMP_MS = 1500;
/** Share of the difference corrected per ms. */
const SLIDE = 0.004;

export function golfClock(): GolfClock {
  let rate = 1;
  let offset: number | null = null;
  let shown: number | null = null;
  let last = 0;
  return {
    heard(server, newRate, local) {
      const heard = server - local * newRate;
      if (offset === null || newRate !== rate || Math.abs(heard - offset) > JUMP_MS * newRate) shown = null;
      offset = shown === null || offset === null ? heard : Math.max(offset, heard);
      rate = newRate;
    },
    read(local) {
      const target = local * rate + (offset ?? 0);
      if (shown === null) shown = target;
      else {
        const dt = Math.max(0, local - last);
        shown += dt * rate;
        shown += (target - shown) * Math.min(1, dt * SLIDE);
      }
      last = local;
      return shown;
    },
  };
}
