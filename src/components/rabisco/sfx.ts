import { kitSfx } from "@/components/roomkit/sfx";
import { noiseBurst, tone } from "@/lib/audio";

export const sfx = {
  ...kitSfx,
  /** A new sheet of paper. */
  page() {
    noiseBurst(0, 0.16, 0.05, 1800);
    noiseBurst(0.12, 0.1, 0.03, 3200);
  },
  hint() {
    tone(1175, 0, 0.08, "sine", 0.05);
    tone(1568, 0.07, 0.12, "sine", 0.05);
  },
  close() {
    tone(520, 0, 0.09, "triangle", 0.07);
    tone(620, 0.09, 0.12, "triangle", 0.07);
  },
  guess() {
    tone(320, 0, 0.04, "sine", 0.03);
  },
  solved(mine: boolean) {
    [659, 880, 1175].forEach((f, i) => tone(f, i * 0.07, 0.16, "triangle", mine ? 0.1 : 0.05));
  },
  reveal(good: boolean) {
    (good ? [523, 659, 784] : [330, 277]).forEach((f, i) => tone(f, i * 0.1, 0.22, "triangle", 0.07));
  },
};
