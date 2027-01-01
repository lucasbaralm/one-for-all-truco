// Futebol de Botão sounds: resin on wood, the net and a small crowd.

import { kitSfx } from "@/components/roomkit/sfx";
import { noiseBurst, tone } from "@/lib/audio";

function whistle() {
  tone(2300, 0, 0.12, "square", 0.03, 2400);
  tone(2300, 0.16, 0.24, "square", 0.03, 2350);
}

export const sfx = {
  ...kitSfx,
  whistle,
  /** Nobody won: the match ends with a whistle. */
  draw: whistle,
  flick() {
    tone(320, 0, 0.05, "triangle", 0.08, 180);
    noiseBurst(0, 0.03, 0.05, 2600);
  },
  /** Two things met; `speed` in units of the pitch per second. */
  knock(speed: number) {
    const k = Math.min(1, speed / 1400);
    tone(900 + k * 500, 0, 0.03 + k * 0.03, "triangle", 0.015 + k * 0.07, 500);
  },
  goal() {
    noiseBurst(0, 0.9, 0.07, 700);
    noiseBurst(0.25, 1.1, 0.05, 1000);
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.24, "square", 0.05));
  },
  conceded() {
    noiseBurst(0, 0.7, 0.04, 500);
    [330, 262].forEach((f, i) => tone(f, i * 0.2, 0.3, "sine", 0.07));
  },
};
