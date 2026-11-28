// Mímica sound effects (primitives in src/lib/audio.ts, the same on/off as the other games).

import { isSoundEnabled, setSoundEnabled, tone, unlockAudio } from "@/lib/audio";

export const sfx = {
  isEnabled: isSoundEnabled,
  setEnabled: setSoundEnabled,
  unlock: unlockAudio,
  /** Someone picked the song and the mime begins. */
  picked() {
    tone(520, 0, 0.09, "triangle", 0.06);
    tone(780, 0.08, 0.12, "triangle", 0.06);
  },
  /** The halfway-point hint. */
  hint() {
    tone(880, 0, 0.08, "sine", 0.06);
    tone(1175, 0.09, 0.12, "sine", 0.06);
  },
  /** Wrong guess. */
  wrong() {
    tone(240, 0, 0.2, "sawtooth", 0.05, 150);
  },
  /** Someone guessed the song. */
  solved() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.08, 0.2, "triangle", 0.09));
  },
  /** Nobody guessed. */
  timeout() {
    [330, 262, 196].forEach((f, i) => tone(f, i * 0.14, 0.3, "sine", 0.08));
  },
  /** Last seconds. */
  tick() {
    tone(1000, 0, 0.04, "square", 0.035);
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
