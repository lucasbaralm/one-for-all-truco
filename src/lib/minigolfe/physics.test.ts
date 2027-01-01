import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/testing/clock";
import { HOLES, drawCourse, holeOf } from "./holes";
import { BALL_R, BAR_R, CUP_SPEED, GRASS_DRAG, type Hole, MAX_PUTT_MS, MAX_SPEED, MIN_SPEED, MOVER_R, STEP_MS, backAndForth, direction, moversAt, onGreen, playPutt, staticWalls, strong, tidyPutt } from "./physics";

const p = (x: number, y: number) => ({ x, y });
/** A plain 1000 x 400 lawn with the cup out of the way. */
const lawn = (extra: Partial<Hole> = {}): Hole => ({
  id: "teste", name: "Teste", par: 2, level: "easy", w: 1000, h: 400, green: [p(0, 0), p(1000, 0), p(1000, 400), p(0, 400)], tee: p(100, 200), cup: p(950, 30), ...extra,
});
const distanceToWalls = (hole: Hole, x: number, y: number) =>
  Math.min(...staticWalls(hole).map(([ax, ay, dx, dy, len2, reach]) => {
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
    return Math.hypot(x - ax - dx * t, y - ay - dy * t) - reach;
  }));

describe("giro e vai e vem sem seno nem cosseno", () => {
  it("a direção bate com seno e cosseno e tem sempre tamanho 1", () => {
    for (let t = -2; t < 2; t += 0.0137) {
      const d = direction(t);
      expect(Math.hypot(d.x, d.y)).toBeCloseTo(1, 12);
      expect(Math.abs(d.x - Math.cos(t * Math.PI * 2))).toBeLessThan(0.004);
      expect(Math.abs(d.y - Math.sin(t * Math.PI * 2))).toBeLessThan(0.004);
    }
  });
  it("a porteira vai e volta no mesmo passo", () => {
    expect([0, 250, 500, 750, 1000].map((ms) => backAndForth(ms, 1000).at)).toEqual([0, 0.5, 1, 0.5, 0]);
    expect([100, 600].map((ms) => backAndForth(ms, 1000).up)).toEqual([true, false]);
  });
  it("a velocidade das pás e das porteiras é a do desenho andando", () => {
    for (const hole of HOLES.filter((h) => h.movers)) {
      const [a, b] = [moversAt(hole.movers, 1000), moversAt(hole.movers, 1001)];
      a.forEach((bar, i) => {
        const v = bar.speedAt(bar.b);
        expect(v.x).toBeCloseTo((b[i].b.x - bar.b.x) * 1000, -1);
        expect(v.y).toBeCloseTo((b[i].b.y - bar.b.y) * 1000, -1);
      });
    }
  });
});

describe("a bola", () => {
  it("a mesma tacada dá sempre o mesmo resultado, com e sem quadros", () => {
    const rng = mulberry32(3);
    for (const hole of HOLES) {
      for (let i = 0; i < 20; i++) {
        const a = rng() * 7;
        const args = [hole, hole.tee, Math.round(Math.cos(a) * 900), Math.round(Math.sin(a) * 900), Math.floor(rng() * 90000)] as const;
        let frames = 0;
        const r = playPutt(...args, () => frames++);
        expect(playPutt(...args)).toEqual(r);
        expect(Math.round(frames * STEP_MS)).toBe(r.ms);
      }
    }
  });
  it("para sozinha na grama, e na areia muito antes", () => {
    const free = playPutt(lawn(), p(100, 200), 600, 0, 0);
    expect(free.how).toBe("rest");
    expect(free.end.x - 100).toBeCloseTo((600 * 600) / (2 * GRASS_DRAG), -1);
    expect(free.end.y).toBe(200);
    const sandy = playPutt(lawn({ sand: [{ x: 200, y: 0, w: 700, h: 400 }] }), p(100, 200), 600, 0, 0);
    expect(sandy.end.x).toBeLessThan(330);
  });
  it("bate na borda e volta com menos força; cerca de dentro também", () => {
    const back = playPutt(lawn(), p(900, 200), 700, 0, 0);
    expect(back.end.x).toBeLessThan(900);
    expect(back.end.x).toBeGreaterThan(400);
    const bar = playPutt(lawn({ bars: [{ a: p(500, 100), b: p(500, 300) }] }), p(100, 200), 900, 0, 0);
    expect(bar.end.x).toBeLessThan(500 - BAR_R - BALL_R);
  });
  it("água acaba com a tacada na hora", () => {
    const r = playPutt(lawn({ water: [{ cx: 500, cy: 200, rx: 80, ry: 80 }] }), p(100, 200), 900, 0, 0);
    expect([r.how, Math.floor(r.end.x / 10)]).toEqual(["water", 42]);
  });
  it("cai no buraco devagar; rápida demais, passa por cima", () => {
    const hole = lawn({ cup: p(400, 200) });
    expect(playPutt(hole, p(300, 200), CUP_SPEED - 100, 0, 0).how).toBe("cup");
    const fast = playPutt(hole, p(300, 200), 900, 0, 0);
    expect(fast.how).toBe("rest");
    expect(fast.end.x).toBeGreaterThan(420);
  });
  it("ladeira forte devolve quem não chega em cima; fraca só entorta", () => {
    const steep = lawn({ slopes: [{ x: 300, y: 0, w: 300, h: 400, push: p(-500, 0) }] });
    expect(playPutt(steep, p(100, 200), 600, 0, 0).end.x).toBeLessThan(300);
    expect(playPutt(steep, p(100, 200), MAX_SPEED, 0, 0).end.x).toBeGreaterThan(600);
    const side = lawn({ slopes: [{ x: 300, y: 0, w: 300, h: 400, push: p(0, 200) }] });
    const r = playPutt(side, p(100, 200), 700, 0, 0);
    expect(r.end.y).toBeGreaterThan(230);
    expect([strong(steep.slopes![0]), strong(side.slopes![0])]).toEqual([true, false]);
  });
  it("almofada chuta de volta, mesmo quem chega devagar", () => {
    const hole = lawn({ bumpers: [{ x: 500, y: 200, r: 30 }] });
    expect(playPutt(hole, p(430, 200), 200, 0, 0).end.x).toBeLessThan(250);
  });
  it("o cata-vento depende da hora da tacada", () => {
    const hole = holeOf("catavento");
    const ends = [0, 600, 1200, 1800].map((at) => playPutt(hole, p(200, 250), 980, 20, at).end.x);
    expect(new Set(ends).size).toBeGreaterThan(1);
    // four equal arms: a quarter of a turn later everything repeats
    expect(playPutt(hole, p(200, 250), 980, 20, 600).end.x).toBeCloseTo(playPutt(hole, p(200, 250), 980, 20, 600 + 1800).end.x, 0);
  });
  it("em mil tacadas malucas por buraco: nunca sai do campo, nunca atravessa cerca, sempre para, e nunca no caminho do que se mexe", () => {
    const rng = mulberry32(11);
    for (const hole of HOLES) {
      let ball = hole.tee;
      let at = 0;
      let slowest = 0;
      for (let i = 0; i < 1000; i++) {
        const angle = rng() * Math.PI * 2;
        const speed = MIN_SPEED + rng() * (MAX_SPEED - MIN_SPEED);
        const v = tidyPutt(Math.cos(angle) * speed, Math.sin(angle) * speed)!;
        let last = ball;
        const r = playPutt(hole, ball, v.x, v.y, at, (x, y) => {
          if (Math.hypot(x - last.x, y - last.y) > BALL_R * 2.5) throw new Error(`${hole.id}: pulo em ${x}, ${y}`);
          last = { x, y };
        });
        expect(onGreen(hole, r.end.x, r.end.y)).toBe(true);
        expect(distanceToWalls(hole, r.end.x, r.end.y)).toBeGreaterThan(-1);
        expect(r.ms).toBeLessThanOrEqual(MAX_PUTT_MS);
        slowest = Math.max(slowest, r.ms);
        if (r.how === "rest") {
          for (const m of hole.movers ?? []) {
            const c = m.kind === "mill" ? m.c : { x: (m.from.x + m.to.x) / 2, y: r.end.y };
            const sweep = m.kind === "mill" ? m.arm : 0;
            const inLane = m.kind === "mill" || Math.abs(r.end.y - (m.from.y + m.to.y) / 2) < Math.abs(m.to.y - m.from.y) / 2 + m.half.y;
            if (inLane) expect(Math.hypot(r.end.x - c.x, r.end.y - c.y)).toBeGreaterThan(sweep + MOVER_R + BALL_R - 1);
          }
          ball = r.end;
        } else ball = hole.tee;
        at += r.ms + 137;
      }
      expect(slowest).toBeLessThan(7000);
    }
  });
});

describe("tidyPutt", () => {
  it("limita a força, arredonda e recusa o que não é tacada", () => {
    expect(tidyPutt(5000, 0)).toEqual({ x: MAX_SPEED, y: 0 });
    expect(tidyPutt(100.4, -50.6)).toEqual({ x: 100, y: -51 });
    for (const [x, y] of [[0, 0], [10, 10], [NaN, 5], [Infinity, 0], ["900", 0], [undefined, null], [1e200, 1e200]]) expect(tidyPutt(x, y)).toBeNull();
  });
});

describe("os buracos", () => {
  it("nove, três de cada dificuldade, com nomes diferentes e sem travessão", () => {
    expect(HOLES).toHaveLength(9);
    expect(new Set(HOLES.map((h) => h.id)).size).toBe(9);
    expect(new Set(HOLES.map((h) => h.name)).size).toBe(9);
    for (const level of ["easy", "medium", "hard"]) expect(HOLES.filter((h) => h.level === level)).toHaveLength(3);
    for (const h of HOLES) expect(h.name).not.toMatch(/[—–]/);
  });
  it("saída e buraco na grama, com folga das cercas, fora da água, e tudo dentro do quadro", () => {
    for (const h of HOLES) {
      for (const at of [h.tee, h.cup]) {
        expect(onGreen(h, at.x, at.y)).toBe(true);
        expect(distanceToWalls(h, at.x, at.y)).toBeGreaterThan(20);
        expect(playPutt({ ...h, cup: p(-99, -99) }, at, 0.0001, 0, 0).how).toBe("rest");
      }
      for (const g of h.green) expect(g.x >= 0 && g.x <= h.w && g.y >= 0 && g.y <= h.h).toBe(true);
    }
  });
  it("tudo que se mexe fica numa ladeira onde nada para", () => {
    for (const h of HOLES) {
      for (const m of h.movers ?? []) {
        const pts = m.kind === "mill" ? [p(m.c.x - m.arm, m.c.y), p(m.c.x + m.arm, m.c.y)] : [m.from, m.to];
        for (const at of pts) expect((h.slopes ?? []).some((s) => strong(s) && at.x - 19 >= s.x && at.x + 19 <= s.x + s.w)).toBe(true);
      }
    }
  });
  it("o campo sorteado vai do fácil ao difícil, sem repetir", () => {
    const rank = { easy: 0, medium: 1, hard: 2 };
    for (const n of [3, 6, 9]) {
      const course = drawCourse(n, mulberry32(n));
      expect(new Set(course).size).toBe(n);
      const levels = course.map((id) => rank[holeOf(id).level]);
      expect(levels).toEqual([...levels].sort());
    }
    expect(new Set(Array.from({ length: 30 }, (_, i) => drawCourse(3, mulberry32(i)).join())).size).toBeGreaterThan(5);
  });
});
