import { describe, expect, it } from "vitest";
import { TIMING } from "./engine";
import { lengthOf, sceneAt, shoot, still } from "./film";
import { keepers, kickOff, playFlick } from "./physics";

const from = kickOff("home");
const flick = { button: 2, vx: 900, vy: 60 };
const film = shoot({ from, flick });
const final = playFlick(from, flick).table;

describe("o filme do peteleco", () => {
  it("começa na mesa de antes e termina na do servidor, com os goleiros já no lugar", () => {
    expect(sceneAt(film, final, 0).buttons).toEqual(from.buttons);
    expect(sceneAt(film, final, -50).ball).toEqual(from.ball);
    expect(sceneAt(film, final, lengthOf(film))).toEqual(still(final));
    expect(sceneAt(film, final, 1e9)).toEqual(still(final));
    expect(lengthOf(film)).toBe(film.ms + TIMING.REST_MS);
  });
  it("não dá pulos: entre dois quadros a 60 por segundo ninguém anda mais que a velocidade máxima", () => {
    let last = sceneAt(film, final, 0);
    for (let t = 16; t < lengthOf(film) + 32; t += 16) {
      const now = sceneAt(film, final, t);
      for (const [a, b] of [...now.buttons.map((p, i) => [p, last.buttons[i]]), [now.ball, last.ball], [now.keepers.home, last.keepers.home]]) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(36);
      last = now;
    }
  });
  it("os goleiros ficam parados durante o lance", () => {
    expect(sceneAt(film, final, film.ms / 2).keepers).toEqual(keepers(from.ball));
  });
  it("guarda as batidas, pra fazer barulho", () => {
    expect(film.knocks.length).toBeGreaterThan(0);
    expect(film.knocks[0].speed).toBeGreaterThan(500);
    expect(film.knocks.every((k, i) => k.ms <= film.ms && (i === 0 || k.ms >= film.knocks[i - 1].ms))).toBe(true);
  });
  it("num gol, a festa segura a bola na rede antes da nova saída", () => {
    const start = { ...from, ball: { x: 900, y: 250 }, buttons: from.buttons.map((b, i) => (i === 2 ? { x: 850, y: 250 } : b)) };
    const goal = shoot({ from: start, flick: { button: 2, vx: 1400, vy: 0 } });
    expect(goal.goal).toBe("home");
    expect(lengthOf(goal)).toBe(goal.ms + TIMING.GOAL_MS);
    expect(sceneAt(goal, kickOff("away"), goal.ms + 1000).ball.x).toBeGreaterThan(1000);
    expect(sceneAt(goal, kickOff("away"), lengthOf(goal)).ball).toEqual({ x: 500, y: 320 });
  });
});
