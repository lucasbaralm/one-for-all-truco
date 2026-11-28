// Test utilities shared by the games' controllers: seeded rng
// (repeatable results, comes from ../random) and a manual clock that
// fires timers in order, without waiting real time.

export { mulberry32 } from "../random";

export function manualClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const earliest = () => [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
  return {
    setTimer: (fn: () => void, ms: number) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimer: (h: unknown) => void timers.delete(h as number),
    now: () => now,
    pending: () => timers.size,
    /** Advances `ms`, firing whatever comes due along the way. */
    advance(ms: number) {
      const target = now + ms;
      for (;;) {
        const next = earliest();
        if (!next || next[1].at > target) break;
        timers.delete(next[0]);
        now = next[1].at;
        next[1].fn();
      }
      now = target;
    },
    /** Runs until nothing is left scheduled; false if it hit the step limit. */
    runAll(maxSteps = 200000) {
      for (let i = 0; i < maxSteps; i++) {
        const next = earliest();
        if (!next) return true;
        timers.delete(next[0]);
        now = Math.max(now, next[1].at);
        next[1].fn();
      }
      return false;
    },
  };
}
