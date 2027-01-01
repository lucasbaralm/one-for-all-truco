// Minigolfe sounds: the club, wood, water and the ball falling in the cup.

import { kitSfx } from "@/components/roomkit/sfx";
import { noiseBurst, tone } from "@/lib/audio";

export const sfx = {
  ...kitSfx,
  putt(power: number) {
    tone(420 + power * 160, 0, 0.05, "triangle", 0.05 + power * 0.06, 240);
    noiseBurst(0, 0.02, 0.03 + power * 0.04, 2800);
  },
  wall() {
    tone(260, 0, 0.05, "triangle", 0.07, 160);
  },
  bumper() {
    tone(520, 0, 0.12, "square", 0.04, 1040);
  },
  mover() {
    tone(190, 0, 0.09, "sawtooth", 0.04, 110);
  },
  splash() {
    noiseBurst(0, 0.35, 0.08, 500);
    tone(500, 0.05, 0.25, "sine", 0.06, 140);
  },
  cup() {
    tone(300, 0, 0.06, "triangle", 0.09, 180);
    tone(220, 0.09, 0.08, "triangle", 0.08, 130);
    [659, 880].forEach((f, i) => tone(f, 0.22 + i * 0.09, 0.16, "sine", 0.06));
  },
  ace() {
    tone(300, 0, 0.06, "triangle", 0.09, 180);
    [659, 784, 988, 1319].forEach((f, i) => tone(f, 0.15 + i * 0.09, 0.24, "triangle", 0.08));
  },
};

/** Nobody won: a draw does not sound like a defeat. */
export const drawSfx = { ...sfx, lose: sfx.yourTurn };
