// Sinuca sounds: the cue, resin on resin, the rubber and the pocket.

import { kitSfx } from "@/components/roomkit/sfx";
import { noiseBurst, tone } from "@/lib/audio";
import type { Knock } from "@/lib/sinuca/physics";

export const sfx = {
  ...kitSfx,
  /** `power` 0 to 1. */
  cue(power: number) {
    tone(420, 0, 0.04, "triangle", 0.04 + power * 0.08, 220);
    noiseBurst(0, 0.025, 0.02 + power * 0.04, 3000);
  },
  knock({ what, speed }: Knock) {
    const k = Math.min(1, speed / 1800);
    if (what === "ball") tone(1900 + k * 500, 0, 0.025 + k * 0.02, "triangle", 0.012 + k * 0.09, 1300);
    else if (what === "rail") tone(170, 0, 0.07, "sine", 0.015 + k * 0.06, 95);
    else {
      tone(210, 0, 0.12, "sine", 0.1, 70);
      noiseBurst(0.05, 0.12, 0.04, 500);
    }
  },
  foul() {
    tone(300, 0, 0.16, "square", 0.04, 200);
    tone(220, 0.16, 0.24, "square", 0.04, 140);
  },
  groups() {
    tone(660, 0, 0.12, "sine", 0.07);
    tone(880, 0.1, 0.18, "sine", 0.07);
  },
};
