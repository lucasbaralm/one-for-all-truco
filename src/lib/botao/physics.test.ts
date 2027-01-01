import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/testing/clock";
import { BALL_MARGIN, BALL_R, BUTTON_R, GOAL_BOTTOM, GOAL_TOP, KEEPER_R, PITCH_H, PITCH_W, Point, Table, keepers, kickOff, playFlick, settle, tidyFlick } from "./physics";

/** Everybody out of the way in the corners of their own half, except who the test places. */
function table(ball: Point, placed: Record<number, Point> = {}): Table {
  const parked = Array.from({ length: 10 }, (_, i) => ({ x: i < 5 ? 60 + i * 62 : 940 - (i - 5) * 62, y: i < 5 ? 610 : 30 }));
  return { buttons: parked.map((p, i) => placed[i] ?? p), ball };
}
const gap = (a: Point, b: Point) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);

describe("a física do peteleco", () => {
  it("o mesmo peteleco dá sempre o mesmo resultado, e os quadros terminam nele", () => {
    const shot = tidyFlick(2, 1100, 130)!;
    const frames: Table[] = [];
    const a = playFlick(kickOff("home"), shot, (t) => frames.push(t));
    expect(playFlick(kickOff("home"), shot)).toEqual(a);
    expect(a.first).toBe("ball");
    expect(frames).toHaveLength(Math.round(a.ms * 0.12));
    expect(frames.at(-1)!.buttons[2].x).toBeCloseTo(a.table.buttons[2].x, 1);
  });

  it("a força tem limite, e o que não é um peteleco não vale", () => {
    expect(tidyFlick(0, 90_000, 0)).toEqual({ button: 0, vx: 1500, vy: 0 });
    for (const [b, x, y] of [[0, 10, 10], [10, 500, 0], [-1, 500, 0], [1.5, 500, 0], ["1", 500, 0], [0, Number.NaN, 0], [0, Infinity, 0], [0, "500", 0], [undefined, undefined, undefined]]) {
      expect(tidyFlick(b, x, y)).toBeNull();
    }
  });

  it("a bola bate na borda e volta mais devagar", () => {
    const ys: number[] = [];
    playFlick(table({ x: 500, y: 100 }, { 0: { x: 500, y: 150 } }), { button: 0, vx: 0, vy: -900 }, (t) => ys.push(t.ball.y));
    const wall = ys.indexOf(Math.min(...ys));
    expect(ys[wall]).toBeGreaterThanOrEqual(BALL_R);
    expect(ys[wall]).toBeLessThan(BALL_R + 12);
    expect(ys[wall + 10]).toBeGreaterThan(ys[wall]);
    expect(ys[wall + 1] - ys[wall]).toBeLessThan(ys[wall - 2] - ys[wall - 1]);
  });

  it("gol: a bola passa inteira da linha, e quem empurrou não entra junto", () => {
    const r = playFlick(table({ x: 900, y: 250 }, { 0: { x: 850, y: 250 }, 9: { x: 700, y: 30 } }), { button: 0, vx: 1400, vy: -60 });
    expect(r.goal).toBe("home");
    expect(r.table.ball.x).toBeGreaterThan(PITCH_W + BALL_R);
    expect(r.table.buttons[0].x).toBeLessThanOrEqual(PITCH_W - BUTTON_R);
  });

  it("gol contra: vale pro outro lado", () => {
    expect(playFlick(table({ x: 100, y: 240 }, { 0: { x: 150, y: 240 } }), { button: 0, vx: -1400, vy: 0 }).goal).toBe("away");
  });

  it("a trave devolve, e fora do gol é parede", () => {
    const at = (y: number) => playFlick(table({ x: 900, y }, { 0: { x: 850, y } }), { button: 0, vx: 1400, vy: 0 }).goal;
    expect(at(GOAL_TOP)).toBeNull();
    expect(at(150)).toBeNull();
    expect(at(GOAL_TOP + 25)).toBe("home");
  });

  it("o goleiro defende o meio e não sai do lugar", () => {
    const r = playFlick(table({ x: 800, y: 320 }, { 0: { x: 750, y: 320 } }), { button: 0, vx: 1500, vy: 0 });
    expect(r.goal).toBeNull();
    expect(keepers({ x: 500, y: 320 }).away).toEqual({ x: PITCH_W - 34, y: 320 });
    // It follows the ball, but there is always a side where at least three balls fit.
    for (const y of [0, 200, 320, 440, 640]) {
      const k = keepers({ x: 0, y }).home.y;
      expect(Math.max(k - KEEPER_R - GOAL_TOP, GOAL_BOTTOM - k - KEEPER_R)).toBeGreaterThan(BALL_R * 6);
    }
  });

  it("diz no que tocou primeiro: bola, rival ou nada", () => {
    const go = (t: Table) => playFlick(t, { button: 0, vx: 900, vy: 0 }).first;
    expect(go(table({ x: 500, y: 320 }, { 0: { x: 400, y: 320 } }))).toBe("ball");
    expect(go(table({ x: 600, y: 320 }, { 0: { x: 400, y: 320 }, 5: { x: 480, y: 320 } }))).toBe("rival");
    expect(go(table({ x: 600, y: 200 }, { 0: { x: 400, y: 400 } }))).toBeNull();
    // A button of mine in the way is neither: what it does after still counts.
    expect(go(table({ x: 470, y: 380 }, { 0: { x: 400, y: 320 }, 1: { x: 480, y: 300 } }))).not.toBe("rival");
  });
});

describe("depois que tudo para", () => {
  it("a bola nunca descansa colada na borda nem embaixo do goleiro", () => {
    for (const ball of [{ x: 12, y: 12 }, { x: 990, y: 630 }, { x: 13, y: 320 }, { x: 40, y: 300 }, { x: 965, y: 350 }]) {
      const t = settle(table(ball));
      expect(t.ball.x).toBeGreaterThanOrEqual(BALL_MARGIN);
      expect(t.ball.x).toBeLessThanOrEqual(PITCH_W - BALL_MARGIN);
      expect(t.ball.y).toBeGreaterThanOrEqual(BALL_MARGIN);
      for (const k of Object.values(keepers(t.ball))) expect(gap(k, t.ball)).toBeGreaterThanOrEqual(KEEPER_R + BALL_R);
    }
  });

  it("nenhum botão fica preso no goleiro que se mexeu", () => {
    const t = settle(table({ x: 500, y: 60 }, { 0: { x: 40, y: 250 }, 5: { x: 960, y: 262 } }));
    const k = keepers(t.ball);
    expect(gap(k.home, t.buttons[0])).toBeGreaterThanOrEqual(KEEPER_R + BUTTON_R);
    expect(gap(k.away, t.buttons[5])).toBeGreaterThanOrEqual(KEEPER_R + BUTTON_R);
  });

  it("900 petelecos ao acaso: todo mundo na mesa, ninguém em cima de ninguém, e nada demora mais que 6 s", () => {
    const rng = mulberry32(9);
    let t = kickOff("home");
    for (let i = 0; i < 900; i++) {
      const shot = tidyFlick(Math.floor(rng() * 10), (rng() - 0.5) * 3000, (rng() - 0.5) * 3000);
      if (!shot) continue;
      const r = playFlick(t, shot);
      expect(r.ms).toBeLessThan(6000);
      if (r.goal) {
        t = kickOff("away");
        continue;
      }
      t = r.table;
      const guard = Object.values(keepers(t.ball));
      t.buttons.forEach((b, n) => {
        expect(b.x >= BUTTON_R && b.x <= PITCH_W - BUTTON_R && b.y >= BUTTON_R && b.y <= PITCH_H - BUTTON_R).toBe(true);
        expect(gap(b, t.ball)).toBeGreaterThan(BUTTON_R + BALL_R - 3);
        for (const k of guard) expect(gap(b, k)).toBeGreaterThan(BUTTON_R + KEEPER_R - 3);
        for (const o of t.buttons.slice(n + 1)) expect(gap(b, o)).toBeGreaterThan(BUTTON_R * 2 - 6);
      });
    }
  });
});
