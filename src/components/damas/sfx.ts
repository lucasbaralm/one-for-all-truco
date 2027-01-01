// Damas sounds: wood on wood (primitives in src/lib/audio.ts).

import { kitSfx } from "@/components/roomkit/sfx";
import { noiseBurst, tone } from "@/lib/audio";

export const sfx = {
  ...kitSfx,
  pick() {
    tone(320, 0, 0.04, "triangle", 0.04);
  },
  move() {
    noiseBurst(0, 0.03, 0.05, 900);
    tone(190, 0, 0.07, "triangle", 0.1, 130);
  },
  capture() {
    noiseBurst(0, 0.05, 0.08, 1200);
    tone(150, 0, 0.1, "triangle", 0.12, 90);
    tone(420, 0.05, 0.07, "triangle", 0.06, 260);
  },
  crown() {
    [523, 659, 880].forEach((f, i) => tone(f, i * 0.07, 0.16, "triangle", 0.08));
  },
};
