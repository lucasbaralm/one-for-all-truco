// The server clock as seen from a screen: each state brings the server's time, and between states the screen estimates it.
// The rate is 1, except in the sped up tests, where the game clock runs N times faster.

export interface ServerClock {
  server: number;
  local: number;
  rate: number;
  /** The first reading: the rate is measured from it, so the longer the match, the less a slow message weighs. */
  first: { server: number; local: number } | null;
}

export const START_CLOCK: ServerClock = { server: 0, local: 0, rate: 1, first: null };

/** Two readings closer than this say nothing about the rate: a message 150 ms late would look like a faster clock. */
const MIN_SPAN_MS = 1000;

export function readClock(prev: ServerClock, server: number, local: number): ServerClock {
  // The clock went back (the room restarted, or the computer's time changed): start measuring again.
  if (!prev.first || server < prev.server || local < prev.local) return { server, local, rate: prev.rate, first: { server, local } };
  const span = local - prev.first.local;
  const rate = span >= MIN_SPAN_MS ? Math.max(1, Math.round((server - prev.first.server) / span)) : prev.rate;
  return { server, local, rate, first: prev.first };
}

export const estimate = (clock: ServerClock, local: number): number => clock.server + (local - clock.local) * clock.rate;
