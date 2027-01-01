// 21 sound effects (primitives in src/lib/audio.ts, the same on/off as the other games).

import { kitSfx } from "@/components/roomkit/sfx";
import { noiseBurst, tone } from "@/lib/audio";

export const sfx = {
  ...kitSfx,
  /** A chip on the felt. */
  chip() {
    tone(1700, 0, 0.03, "triangle", 0.05, 1300);
    tone(2100, 0.03, 0.03, "triangle", 0.03, 1700);
  },
  card() {
    noiseBurst(0, 0.06, 0.05, 2200);
  },
  /** The house turns a card. */
  turn() {
    noiseBurst(0, 0.08, 0.06, 1500);
    tone(320, 0.02, 0.06, "triangle", 0.04, 240);
  },
  good() {
    [659, 880].forEach((f, i) => tone(f, i * 0.09, 0.16, "triangle", 0.08));
  },
  natural() {
    [659, 880, 1175].forEach((f, i) => tone(f, i * 0.08, 0.18, "triangle", 0.09));
  },
  even() {
    tone(520, 0, 0.14, "sine", 0.06);
  },
  bad() {
    tone(260, 0, 0.2, "sine", 0.07, 180);
  },
};
