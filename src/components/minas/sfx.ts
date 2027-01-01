// Campo Minado sounds (primitives in src/lib/audio.ts), on top of the ones every kit game has.

import { kitSfx } from "@/components/roomkit/sfx";
import { noiseBurst, tone } from "@/lib/audio";

export const sfx = {
  ...kitSfx,
  /** The hoe in the ground. */
  dig() {
    noiseBurst(0, 0.05, 0.05, 900);
    tone(180, 0, 0.06, "triangle", 0.06, 120);
  },
  flag() {
    tone(520, 0, 0.06, "square", 0.04);
    tone(700, 0.05, 0.08, "square", 0.04);
  },
  boom() {
    noiseBurst(0, 0.45, 0.16, 90);
    tone(110, 0, 0.5, "sawtooth", 0.12, 35);
  },
  /** Somebody else's, far away. */
  farBoom() {
    noiseBurst(0, 0.25, 0.04, 90);
    tone(90, 0, 0.25, "sine", 0.05, 45);
  },
  half() {
    [523, 659].forEach((f, i) => tone(f, i * 0.09, 0.14, "triangle", 0.07));
  },
  go() {
    tone(880, 0, 0.25, "square", 0.05);
  },
};
