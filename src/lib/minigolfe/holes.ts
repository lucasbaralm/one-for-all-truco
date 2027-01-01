// The holes of Minigolfe, as data (see Hole in physics.ts). Original designs, from easy to hard, three of each. Every moving
// thing lies on a slope stronger than the grass: a ball never comes to rest where the pinwheel or a gate passes.

import type { Hole, Point } from "./physics";

const p = (x: number, y: number): Point => ({ x, y });
const shape = (...n: number[]): Point[] => Array.from({ length: n.length / 2 }, (_, i) => p(n[i * 2], n[i * 2 + 1]));

export const HOLES: readonly Hole[] = [
  // ── easy ──
  {
    id: "passo", name: "Primeiro Passo", par: 2, level: "easy", w: 1000, h: 420,
    green: shape(30, 80, 80, 30, 920, 30, 970, 80, 970, 340, 920, 390, 80, 390, 30, 340),
    tee: p(110, 210), cup: p(880, 210),
    bars: [{ a: p(520, 145), b: p(520, 275) }],
  },
  {
    id: "girassol", name: "Esquina do Girassol", par: 2, level: "easy", w: 1000, h: 560,
    green: shape(30, 340, 770, 340, 770, 30, 970, 30, 970, 410, 850, 530, 30, 530),
    tee: p(110, 435), cup: p(870, 105),
  },
  {
    id: "praia", name: "Praia de Mentira", par: 2, level: "easy", w: 1000, h: 480,
    green: shape(30, 130, 150, 30, 850, 30, 970, 130, 970, 350, 850, 450, 150, 450, 30, 350),
    tee: p(110, 150), cup: p(880, 330),
    sand: [{ cx: 400, cy: 175, rx: 130, ry: 80 }, { cx: 640, cy: 330, rx: 120, ry: 72 }],
  },
  // ── medium ──
  {
    id: "patos", name: "Lago dos Patos", par: 3, level: "medium", w: 1000, h: 560,
    green: shape(30, 130, 130, 30, 870, 30, 970, 130, 970, 430, 870, 530, 130, 530, 30, 430),
    tee: p(110, 210), cup: p(890, 350),
    water: [{ cx: 500, cy: 187, rx: 170, ry: 72 }, { cx: 500, cy: 373, rx: 170, ry: 72 }],
  },
  {
    id: "ladeira", name: "Ladeira da Vovó", par: 3, level: "medium", w: 1000, h: 500,
    green: shape(30, 190, 340, 190, 340, 30, 970, 30, 970, 470, 30, 470),
    tee: p(110, 330), cup: p(880, 115),
    bars: [{ a: p(760, 30), b: p(760, 215) }],
    slopes: [{ x: 370, y: 30, w: 230, h: 440, push: p(-450, 0) }],
  },
  {
    id: "cogumelos", name: "Pulo dos Cogumelos", par: 3, level: "medium", w: 1000, h: 560,
    green: shape(30, 110, 110, 30, 890, 30, 970, 110, 970, 450, 890, 530, 110, 530, 30, 450),
    tee: p(110, 280), cup: p(885, 280),
    bumpers: [{ x: 370, y: 165, r: 32 }, { x: 370, y: 395, r: 32 }, { x: 520, y: 280, r: 38 }, { x: 670, y: 150, r: 32 }, { x: 670, y: 410, r: 32 }],
  },
  // ── hard ──
  {
    id: "catavento", name: "Cata-vento de Papel", par: 3, level: "hard", w: 1000, h: 500,
    green: shape(30, 30, 330, 30, 420, 130, 580, 130, 670, 30, 970, 30, 970, 470, 670, 470, 580, 370, 420, 370, 330, 470, 30, 470),
    tee: p(110, 370), cup: p(880, 120),
    slopes: [{ x: 370, y: 130, w: 130, h: 240, push: p(-440, 0) }, { x: 500, y: 130, w: 130, h: 240, push: p(440, 0) }],
    movers: [{ kind: "mill", c: p(500, 250), arm: 96, arms: 4, turnMs: 7200 }],
  },
  {
    id: "porteiras", name: "Porteiras Teimosas", par: 4, level: "hard", w: 1000, h: 560,
    green: shape(30, 30, 900, 30, 970, 100, 970, 530, 100, 530, 30, 460),
    tee: p(120, 120), cup: p(880, 440),
    bars: [{ a: p(350, 30), b: p(350, 360) }, { a: p(660, 530), b: p(660, 200) }],
    slopes: [{ x: 290, y: 372, w: 120, h: 158, push: p(-430, 0) }, { x: 600, y: 30, w: 120, h: 158, push: p(-430, 0) }],
    movers: [
      { kind: "gate", from: p(350, 410), to: p(350, 490), half: p(0, 32), periodMs: 4200 },
      { kind: "gate", from: p(660, 150), to: p(660, 70), half: p(0, 32), periodMs: 3400 },
    ],
  },
  {
    id: "caracol", name: "Volta do Caracol", par: 4, level: "hard", w: 1000, h: 560,
    green: shape(30, 30, 130, 30, 870, 30, 970, 130, 970, 430, 870, 530, 30, 530, 30, 130),
    tee: p(100, 465), cup: p(660, 285),
    bars: [{ a: p(30, 400), b: p(800, 400) }, { a: p(800, 400), b: p(800, 170) }, { a: p(800, 170), b: p(210, 170) }],
    sand: [{ cx: 420, cy: 345, rx: 110, ry: 40 }],
    water: [{ cx: 480, cy: 520, rx: 95, ry: 42 }],
    slopes: [{ x: 300, y: 30, w: 420, h: 132, push: p(-240, 0) }],
  },
];

export const holeOf = (id: string): Hole => HOLES.find((h) => h.id === id) ?? HOLES[0];

/** The course: as many of each difficulty, easy first. `rng` shuffles inside each one. */
export function drawCourse(holes: number, rng: () => number): string[] {
  const each = Math.ceil(holes / 3);
  return (["easy", "medium", "hard"] as const).flatMap((level) => {
    const pool = HOLES.filter((h) => h.level === level).map((h) => h.id);
    const picked: string[] = [];
    while (picked.length < each && pool.length > 0) picked.push(...pool.splice(Math.floor(rng() * pool.length), 1));
    return picked;
  });
}
