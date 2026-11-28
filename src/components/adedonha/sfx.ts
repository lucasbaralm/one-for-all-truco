// Adedonha sound effects (primitives in src/lib/audio.ts, the same on/off switch as the other games).

import { isSoundEnabled, noiseBurst, setSoundEnabled, tone, unlockAudio } from "@/lib/audio";

export const sfx = {
  isEnabled: isSoundEnabled,
  setEnabled: setSoundEnabled,
  unlock: unlockAudio,
  /** The letter draw: a roulette slowing down. */
  draw() {
    const steps = [0, 0.09, 0.19, 0.3, 0.43, 0.58, 0.76, 0.98, 1.24, 1.55, 1.9, 2.3];
    steps.forEach((t, i) => tone(700 + (i % 3) * 90, t, 0.05, "square", 0.03));
  },
  /** The letter shows up: writing starts. */
  letter() {
    [523, 784, 1047].forEach((f, i) => tone(f, i * 0.07, 0.18, "triangle", 0.08));
  },
  /** Someone shouted STOP. */
  stop() {
    noiseBurst(0, 0.12, 0.06, 900);
    tone(880, 0, 0.16, "sawtooth", 0.07);
    tone(660, 0.16, 0.16, "sawtooth", 0.07);
    tone(880, 0.32, 0.22, "sawtooth", 0.07);
  },
  /** The writing time ran out. */
  timeUp() {
    tone(520, 0, 0.2, "sine", 0.08, 300);
    tone(300, 0.2, 0.3, "sine", 0.08, 180);
  },
  /** I flagged (or unflagged) an answer. */
  flag(on: boolean) {
    if (on) tone(300, 0, 0.12, "square", 0.05, 200);
    else tone(500, 0, 0.08, "triangle", 0.05);
  },
  /** I pressed "Pronto". */
  ready() {
    tone(660, 0, 0.08, "triangle", 0.06);
    tone(990, 0.07, 0.12, "triangle", 0.06);
  },
  /** The round's score shows up (higher and longer the more points). */
  roundScore(points: number) {
    const notes = Math.max(2, Math.min(6, Math.round(points / 20) + 2));
    for (let i = 0; i < notes; i++) tone(440 * Math.pow(2, i / 6), i * 0.08, 0.16, "triangle", 0.07);
  },
  /** Last seconds of the writing time. */
  tick() {
    tone(1000, 0, 0.04, "square", 0.035);
  },
  win() {
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.12, 0.28, "triangle", 0.1));
  },
  lose() {
    [392, 330, 262].forEach((f, i) => tone(f, i * 0.16, 0.3, "sine", 0.08));
  },
  emoji() {
    tone(900, 0, 0.06, "sine", 0.05);
  },
};
