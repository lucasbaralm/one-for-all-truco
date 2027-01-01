// Memória sounds (primitives in src/lib/audio.ts, the same on/off as the other games).

import { kitSfx } from "@/components/roomkit/sfx";
import { noiseBurst, tone } from "@/lib/audio";

export const sfx = {
  ...kitSfx,
  flip() {
    noiseBurst(0, 0.05, 0.05, 2200);
    tone(420, 0, 0.06, "triangle", 0.05, 560);
  },
  /** Higher at each pair in a row. */
  pair(run: number) {
    const up = 2 ** (Math.min(run - 1, 7) / 12);
    tone(660 * up, 0.08, 0.12, "triangle", 0.09);
    tone(990 * up, 0.18, 0.22, "triangle", 0.09);
  },
  miss() {
    tone(300, 0.3, 0.14, "sine", 0.06, 230);
  },
  pass() {
    tone(220, 0, 0.2, "sine", 0.06, 150);
  },
};
