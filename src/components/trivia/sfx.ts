// Trivia sounds (primitives in src/lib/audio.ts), on top of the ones every kit game has.

import { kitSfx } from "@/components/roomkit/sfx";
import { noiseBurst, tone } from "@/lib/audio";

export const sfx = {
  ...kitSfx,
  /** My answer is in. */
  lock() {
    tone(330, 0, 0.07, "square", 0.04);
    tone(495, 0.06, 0.1, "square", 0.04);
  },
  /** Get ready: the curtain. */
  curtain() {
    noiseBurst(0, 0.22, 0.04, 1200);
    tone(262, 0, 0.3, "triangle", 0.06, 523);
  },
  right() {
    [659, 880, 1175].forEach((f, i) => tone(f, i * 0.08, 0.22, "triangle", 0.1));
  },
  wrong() {
    tone(220, 0, 0.18, "sawtooth", 0.05, 165);
    tone(165, 0.16, 0.28, "sawtooth", 0.05, 110);
  },
  reveal() {
    tone(523, 0, 0.2, "sine", 0.07);
  },
};
