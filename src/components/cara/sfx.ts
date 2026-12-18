// Cara a Cara sound effects (primitives in src/lib/audio.ts, the same on/off as the other games).

import { isSoundEnabled, setSoundEnabled, tone, unlockAudio } from "@/lib/audio";

export const sfx = {
  isEnabled: isSoundEnabled,
  setEnabled: setSoundEnabled,
  unlock: unlockAudio,
  /** A new board was dealt. */
  deal() {
    [0, 0.05, 0.1, 0.15, 0.2].forEach((t, i) => tone(300 + i * 60, t, 0.05, "triangle", 0.035));
  },
  /** A question arrived (or was sent). */
  ask() {
    tone(587, 0, 0.09, "sine", 0.06);
    tone(784, 0.08, 0.12, "sine", 0.06);
  },
  yes() {
    tone(660, 0, 0.1, "triangle", 0.07);
    tone(990, 0.08, 0.16, "triangle", 0.07);
  },
  no() {
    tone(330, 0, 0.12, "triangle", 0.07);
    tone(220, 0.1, 0.18, "triangle", 0.07);
  },
  unsure() {
    tone(440, 0, 0.1, "sine", 0.05);
    tone(440, 0.14, 0.1, "sine", 0.05);
  },
  /** A card flipped on my board. */
  flip() {
    tone(1400, 0, 0.03, "square", 0.02, 700);
  },
  right() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.08, 0.2, "triangle", 0.09));
  },
  wrong() {
    tone(260, 0, 0.14, "sawtooth", 0.06, 180);
    tone(180, 0.16, 0.26, "sawtooth", 0.06, 100);
  },
  yourTurn() {
    tone(740, 0, 0.1, "sine", 0.07);
    tone(988, 0.08, 0.14, "sine", 0.07);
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
