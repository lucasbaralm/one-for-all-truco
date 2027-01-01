// Conchavo sounds (primitives in src/lib/audio.ts), on top of the ones every kit game has.

import { kitSfx } from "@/components/roomkit/sfx";
import { noiseBurst, tone } from "@/lib/audio";

export const sfx = {
  ...kitSfx,
  /** A card on the table. */
  claim() {
    noiseBurst(0, 0.05, 0.05, 1400);
    tone(294, 0.02, 0.12, "triangle", 0.07);
  },
  block() {
    tone(196, 0, 0.12, "square", 0.05);
    tone(165, 0.1, 0.18, "square", 0.05);
  },
  coins(n: number) {
    for (let i = 0; i < Math.min(4, Math.max(1, n)); i++) tone(1320 + i * 90, i * 0.07, 0.09, "sine", 0.06);
  },
  /** The drum roll, then the answer. */
  doubt(proven: boolean) {
    noiseBurst(0, 0.12, 0.12, 200);
    tone(98, 0, 0.3, "sawtooth", 0.1, 60);
    for (let i = 0; i < 6; i++) noiseBurst(0.35 + i * 0.09, 0.04, 0.04, 700);
    if (proven) [392, 523, 659].forEach((f, i) => tone(f, 0.95 + i * 0.08, 0.2, "triangle", 0.09));
    else [330, 262, 196].forEach((f, i) => tone(f, 0.95 + i * 0.11, 0.24, "sawtooth", 0.06));
  },
  /** An ally leaves. */
  lost() {
    tone(220, 0, 0.3, "triangle", 0.09, 110);
    noiseBurst(0.02, 0.12, 0.05, 500);
  },
  peek() {
    tone(660, 0, 0.12, "sine", 0.05, 880);
    tone(880, 0.12, 0.12, "sine", 0.05, 660);
  },
};
