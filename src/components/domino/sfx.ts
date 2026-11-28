// Dominoes sound effects (primitives in src/lib/audio.ts, the same on/off switch as the other games).

import { isSoundEnabled, noiseBurst, setSoundEnabled, tone, unlockAudio } from "@/lib/audio";
import type { FinishKind } from "@/lib/domino/engine";

export const sfx = {
  isEnabled: isSoundEnabled,
  setEnabled: setSoundEnabled,
  unlock: unlockAudio,
  /** Tile clacking on the table. */
  play() {
    noiseBurst(0, 0.04, 0.09, 2800);
    tone(180, 0, 0.06, "triangle", 0.08, 120);
  },
  /** Picking a tile that fits both ends. */
  select() {
    tone(620, 0, 0.05, "sine", 0.05);
  },
  /** Tiles sliding out of the boneyard (one tick per tile, up to a few). */
  draw(n = 1) {
    for (let i = 0; i < Math.min(n, 5); i++) noiseBurst(i * 0.08, 0.06, 0.04, 1600);
  },
  /** Knock on the table: "passo". */
  pass() {
    tone(140, 0, 0.08, "sine", 0.09, 90);
    tone(140, 0.12, 0.08, "sine", 0.09, 90);
  },
  batida(kind: FinishKind) {
    const notes = kind === "cruzada" ? [523, 659, 784, 1047, 1319] : kind === "laelo" ? [523, 659, 784, 1047] : kind === "carroca" ? [523, 659, 784] : [523, 784];
    noiseBurst(0, 0.06, 0.12, 2200);
    notes.forEach((f, i) => tone(f, 0.08 + i * 0.09, 0.2, "triangle", 0.09));
  },
  /** Locked game. */
  trancou() {
    tone(220, 0, 0.18, "square", 0.05, 160);
    tone(165, 0.2, 0.3, "square", 0.05, 110);
  },
  yourTurn() {
    tone(740, 0, 0.1, "sine", 0.07);
    tone(988, 0.08, 0.14, "sine", 0.07);
  },
  win() {
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.12, 0.28, "triangle", 0.1));
  },
  lose() {
    [392, 330, 262].forEach((f, i) => tone(f, i * 0.16, 0.3, "sine", 0.08));
  },
  emoji() {
    tone(900, 0, 0.06, "sine", 0.05);
  },
};
