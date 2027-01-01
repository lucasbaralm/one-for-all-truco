// The sounds every newer game has (primitives in src/lib/audio.ts, one on/off for the whole site). Each game spreads this
// object and adds its own.

import { isSoundEnabled, setSoundEnabled, tone, unlockAudio } from "@/lib/audio";

export const kitSfx = {
  isEnabled: isSoundEnabled,
  setEnabled: setSoundEnabled,
  unlock: unlockAudio,
  yourTurn() {
    tone(740, 0, 0.1, "sine", 0.07);
    tone(988, 0.08, 0.14, "sine", 0.07);
  },
  tick() {
    tone(1200, 0, 0.04, "square", 0.03);
  },
  win() {
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.12, 0.28, "triangle", 0.1));
  },
  lose() {
    [392, 330, 262].forEach((f, i) => tone(f, i * 0.16, 0.3, "sine", 0.08));
  },
  /** Nobody won. */
  draw() {
    [440, 440, 523].forEach((f, i) => tone(f, i * 0.16, 0.24, "triangle", 0.08));
  },
  emoji() {
    tone(900, 0, 0.06, "sine", 0.05);
  },
};
export type KitSfx = typeof kitSfx;
