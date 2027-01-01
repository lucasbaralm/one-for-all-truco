import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/testing/clock";
import { golfClock } from "./clock";
import { MIN_PULL, aimFrom, fitHole, holeTransform, pullFor, toHole, toScreen } from "./fit";
import { filmOf, spotAt } from "./film";
import { HOLES } from "./holes";
import { MAX_SPEED, playPutt } from "./physics";

describe("o buraco na tela", () => {
  const wide = fitHole(1000, 500, 1200, 560);
  const phone = fitHole(1000, 500, 340, 560);
  it("deitado na tela larga, em pé no celular, sempre o maior que cabe", () => {
    expect(wide).toMatchObject({ turned: false, scale: 1.12, width: 1120, height: 560 });
    expect(phone.turned).toBe(true);
    expect(phone.height).toBe(560);
    expect(phone.width).toBe(280);
  });
  it("ida e volta: o dedo cai no mesmo ponto do campo", () => {
    for (const f of [wide, phone]) {
      for (const p of [{ x: 0, y: 0 }, { x: 730, y: 120 }, { x: 1000, y: 500 }]) {
        const s = toScreen(f, p);
        expect(s.x >= 0 && s.x <= f.width && s.y >= 0 && s.y <= f.height).toBe(true);
        const back = toHole(f, s);
        expect([back.x, back.y]).toEqual([expect.closeTo(p.x, 6), expect.closeTo(p.y, 6)]);
      }
    }
  });
  it("em pé, a saída (esquerda) fica embaixo e o buraco (direita) em cima, sem espelhar", () => {
    const tee = toScreen(phone, { x: 100, y: 250 });
    const cup = toScreen(phone, { x: 900, y: 250 });
    expect(cup.y).toBeLessThan(tee.y);
    expect(toScreen(phone, { x: 100, y: 400 }).x).toBeGreaterThan(tee.x);
    // the SVG transform does the same
    const [a, b, c, d, e, f] = holeTransform(phone)!.match(/-?[\d.]+/g)!.map(Number);
    const p = { x: 730, y: 120 };
    expect({ x: (a * p.x + c * p.y + e) * phone.scale, y: (b * p.x + d * p.y + f) * phone.scale }).toEqual({ x: expect.closeTo(toScreen(phone, p).x, 6), y: expect.closeTo(toScreen(phone, p).y, 6) });
    expect(holeTransform(wide)).toBeUndefined();
  });
  it("puxar pra um lado manda a bola pro outro, nos dois jeitos", () => {
    const full = pullFor(wide);
    const right = aimFrom(wide, -full, 0)!;
    expect([Math.round(right.vx), Math.abs(right.vy), right.power]).toEqual([MAX_SPEED, 0, 1]);
    // on the phone, pulling down sends it up, which is forward in the hole
    const up = aimFrom(phone, 0, pullFor(phone) * 2)!;
    expect([Math.round(up.vx), Math.abs(up.vy)]).toEqual([MAX_SPEED, 0]);
    const left = aimFrom(phone, 200, 0)!;
    expect(Math.round(left.vy)).toBeLessThan(0);
    expect(Math.abs(left.vx)).toBeLessThan(1);
  });
  it("puxão curtinho é desistência, e a força cresce com o puxão", () => {
    expect(aimFrom(wide, MIN_PULL - 1, 0)).toBeNull();
    const speeds = [20, 60, 120, 200].map((d) => Math.hypot(aimFrom(wide, d, 0)!.vx, aimFrom(wide, d, 0)!.vy));
    expect(speeds).toEqual([...speeds].sort((a, b) => a - b));
  });
});

describe("o relógio do buraco", () => {
  it("anda liso mesmo com mensagens que atrasam cada uma um tanto", () => {
    const rng = mulberry32(4);
    const c = golfClock();
    let last = -Infinity;
    for (let t = 0; t < 20_000; t += 16) {
      // a message every ~100 ms that took 20 to 140 ms to get here
      if (t % 96 === 0) c.heard(500_000 + t - (20 + rng() * 120), 1, t);
      const now = c.read(t);
      expect(now).toBeGreaterThan(last);
      if (t > 3000) {
        expect(now - last).toBeLessThan(24);
        expect(Math.abs(500_000 + t - now)).toBeLessThan(40);
      }
      last = now;
    }
  });
  it("acompanha o servidor acelerado e se acerta depois de um pulo", () => {
    const c = golfClock();
    c.heard(1000, 4, 0);
    c.read(0);
    expect(c.read(500)).toBe(3000);
    c.heard(90_000, 4, 600);
    expect(c.read(600)).toBe(90_000);
  });
});

describe("o filme da tacada", () => {
  it("começa onde a bola está, acaba onde o servidor diz e anda liso no meio", () => {
    for (const hole of HOLES) {
      const film = filmOf(hole, { from: hole.tee, vx: 800, vy: 60, at: 1234 });
      const r = playPutt(hole, hole.tee, 800, 60, 1234);
      expect(spotAt(film, -5)).toEqual(hole.tee);
      expect(spotAt(film, 0)).toEqual(hole.tee);
      expect(spotAt(film, r.ms + 5)).toEqual(r.end);
      expect([film.ms, film.how]).toEqual([r.ms, r.how]);
      for (let t = 0; t < r.ms - 20; t += 5) {
        const [a, b] = [spotAt(film, t), spotAt(film, t + 5)];
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(18);
      }
    }
  });
  it("anota as batidas", () => {
    expect(filmOf(HOLES[0], { from: HOLES[0].tee, vx: 900, vy: 0, at: 0 }).knocks[0].kind).toBe("wall");
    const popcorn = HOLES.find((h) => h.bumpers)!;
    expect(filmOf(popcorn, { from: popcorn.tee, vx: 900, vy: 0, at: 0 }).knocks[0].kind).toBe("bumper");
  });
});
