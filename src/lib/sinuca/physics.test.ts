import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/testing/clock";
import { BALL_R, HEAD_X, MAX_MS, MAX_SPEED, MIN_SPEED, POCKETS, type Point, TABLE_H, TABLE_W, type Table, freeSpot, isFree, playShot, rack, tidyPoint, tidyShot } from "./physics";

/** A table with only these balls. */
const put = (balls: Record<number, [number, number]>): Table => Array.from({ length: 16 }, (_, i) => (balls[i] ? { x: balls[i][0], y: balls[i][1] } : null));
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

describe("sinuca: a física", () => {
  it("a mesma tacada dá sempre a mesma mesa, com e sem filme", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const table = rack(mulberry32(seed));
      const shot = { vx: MAX_SPEED, vy: seed * 3 };
      const a = playShot(table, shot);
      let frames = 0;
      expect(playShot(table, shot, () => frames++)).toEqual(a);
      expect(frames).toBeGreaterThan(60);
    }
  });

  it("um valor conhecido: se isto mudar, as salas abertas e as telas deixam de concordar", () => {
    const r = playShot(put({ 0: [200, 250], 1: [600, 262] }), { vx: 1200, vy: 0 });
    expect(r.first).toBe(1);
    expect(r).toMatchSnapshot();
  });

  it("nunca deixa bola fora da mesa, uma em cima da outra, nem andando para sempre", () => {
    const rng = mulberry32(7);
    let table = rack(rng);
    for (let i = 0; i < 400; i++) {
      const a = rng() * Math.PI * 2;
      const v = MIN_SPEED + rng() * (MAX_SPEED - MIN_SPEED);
      const before = table.filter(Boolean).length;
      const r = playShot(table, { vx: Math.cos(a) * v, vy: Math.sin(a) * v });
      expect(r.ms).toBeLessThanOrEqual(MAX_MS);
      const balls = r.table.flatMap((p) => (p ? [p] : []));
      expect(balls.length + r.pocketed.length).toBe(before);
      for (const [n, p] of balls.entries()) {
        expect(p.x > 0 && p.x < TABLE_W && p.y > 0 && p.y < TABLE_H).toBe(true);
        for (const q of balls.slice(n + 1)) expect(gap(p, q)).toBeGreaterThan(2 * BALL_R - 0.05);
      }
      table = r.table[0] ? r.table : r.table.map((p, b) => (b === 0 ? freeSpot(r.table, { x: 210, y: 250 }, 0) : p));
      if (balls.length < 5) table = rack(rng);
    }
  });

  it("na força máxima não atravessa uma bola encostada na tabela nem a própria tabela", () => {
    const r = playShot(put({ 0: [200, 250], 1: [986, 250] }), { vx: MAX_SPEED, vy: 0 });
    expect([r.first, r.pocketed, r.rail]).toEqual([1, [], true]);
    const wall = playShot(put({ 0: [200, 250] }), { vx: -MAX_SPEED, vy: 0 });
    expect(wall.table[0]!.x).toBeGreaterThanOrEqual(BALL_R);
    expect(wall.first).toBeNull();
  });

  it("de frente, a branca passa a velocidade e quase para; de lado, saem em ângulo reto", () => {
    const full = playShot(put({ 0: [300, 250], 1: [500, 250] }), { vx: 700, vy: 0 });
    expect(full.table[0]!.x).toBeLessThan(495);
    expect(full.table[1]!.x).toBeGreaterThan(700);
    let cut: { a: Point; b: Point } | null = null;
    playShot(put({ 0: [300, 250], 1: [500, 270] }), { vx: 700, vy: 0 }, (t) => {
      if (!cut && gap(t[1]!, { x: 500, y: 270 }) > 40) cut = { a: t[0]!, b: t[1]! };
    });
    const contact = { x: 500 - Math.sqrt(4 * BALL_R * BALL_R - 400), y: 250 };
    const [a, b] = [{ x: cut!.a.x - contact.x, y: cut!.a.y - contact.y }, { x: cut!.b.x - 500, y: cut!.b.y - 270 }];
    expect(Math.abs((a.x * b.x + a.y * b.y) / (Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y)))).toBeLessThan(0.08);
  });

  it("as seis caçapas recebem uma bola mandada para elas, e a tabela ao lado devolve", () => {
    for (const p of POCKETS) {
      const from = { x: p.x === 500 ? 500 : p.x < 0 ? 200 : 800, y: p.y < 0 ? 200 : 300 };
      const d = gap(from, p);
      const r = playShot(put({ 0: [from.x, from.y] }), { vx: ((p.x - from.x) / d) * 900, vy: ((p.y - from.y) / d) * 900 });
      expect(r.pocketed).toEqual([0]);
      expect(r.table[0]).toBeNull();
    }
    // along the rail it goes over the middle pocket, and a ball sent beside a pocket stays
    expect(playShot(put({ 0: [300, 14] }), { vx: 500, vy: 0 }).pocketed).toEqual([]);
    expect(playShot(put({ 0: [440, 200] }), { vx: 0, vy: -900 }).pocketed).toEqual([]);
  });

  it("conta quem tocou na tabela e em que ordem caiu", () => {
    const r = playShot(put({ 0: [100, 100], 3: [40, 40], 5: [900, 400] }), { vx: -500, vy: -500 });
    expect(r.pocketed[0]).toBe(3);
    expect(r.railed).toBe(0);
    const rail = playShot(put({ 0: [500, 250], 2: [500, 440] }), { vx: 40, vy: 700 });
    expect([rail.first, rail.rail, rail.railed]).toEqual([2, true, 1]);
    // a rail before the first ball doesn't count
    expect(playShot(put({ 0: [300, 100], 2: [300, 250] }), { vx: 0, vy: -480 })).toMatchObject({ first: 2, rail: false });
  });
});

describe("sinuca: o triângulo e a branca na mão", () => {
  it("15 bolas sem se encostar demais, a 8 no meio e um tipo em cada canto de trás", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const t = rack(mulberry32(seed));
      expect(t.every(Boolean)).toBe(true);
      const byX = t.flatMap((p, i) => (p && i > 0 ? [{ i, ...p }] : [])).sort((a, b) => a.x - b.x);
      for (const a of byX) for (const b of byX) if (a.i < b.i) expect(gap(a, b)).toBeGreaterThanOrEqual(2 * BALL_R - 0.011);
      const back = byX.slice(-5).sort((a, b) => a.y - b.y);
      expect(back[0].i < 8).not.toBe(back[4].i < 8);
      const third = byX.slice(3, 6).sort((a, b) => a.y - b.y);
      expect(third[1].i).toBe(8);
      expect(t[0]!.x).toBeLessThan(HEAD_X);
    }
  });

  it("uma boa saída espalha de verdade", () => {
    let good = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const r = playShot(rack(mulberry32(seed)), { vx: MAX_SPEED, vy: seed % 9 });
      if (r.pocketed.some((b) => b > 0) || r.railed >= 3) good++;
    }
    expect(good).toBeGreaterThan(90);
  });

  it("isFree e freeSpot: nem fora, nem na boca da caçapa, nem em cima de outra bola", () => {
    const t = put({ 0: [210, 250], 4: [400, 100] });
    expect(isFree(t, { x: 400, y: 120 })).toBe(false);
    expect(isFree(t, { x: 210, y: 250 })).toBe(true);
    expect(isFree(t, { x: 14, y: 14 })).toBe(false);
    expect(isFree(t, { x: 5, y: 250 })).toBe(false);
    expect(freeSpot(t, { x: 400, y: 100 }, 8)).toEqual({ x: 428, y: 100 });
    expect(freeSpot(t, { x: 730, y: 250 }, 8)).toEqual({ x: 730, y: 250 });
  });

  it("a tacada que chega do cliente é conferida e limitada", () => {
    expect(tidyShot(100, 0)).toEqual({ vx: 100, vy: 0 });
    expect(Math.hypot(...Object.values(tidyShot(1e9, 1e9)!))).toBeCloseTo(MAX_SPEED, 0);
    for (const bad of [[0, 0], [10, 10], [NaN, 5], [Infinity, 0], ["9", 900], [undefined, 1], [1e300, 1e300]]) expect(tidyShot(bad[0], bad[1])).toBeNull();
    expect(tidyPoint({ x: 1.23456, y: 2 })).toEqual({ x: 1.23, y: 2 });
    for (const bad of [null, 3, { x: 1 }, { x: "1", y: 2 }, { x: NaN, y: 0 }]) expect(tidyPoint(bad)).toBeNull();
  });
});
