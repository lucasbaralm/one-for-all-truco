import { describe, expect, it } from "vitest";
import { Look, PULL_MAX, PULL_MIN, aimLine, flickFrom, fullPull, grab, powerOf, reachOf, roomToEdge, sizeOf, toPicture, toPitch, turn, unturn } from "./aim";
import { MAX_SPEED, PITCH_H, PITCH_W, Table, kickOff, playFlick } from "./physics";

const LOOKS: Look[] = [
  { side: "home", standing: false },
  { side: "away", standing: false },
  { side: "home", standing: true },
  { side: "away", standing: true },
];

describe("o campo na tela", () => {
  it("nos quatro jeitos de olhar, ir e voltar dá no mesmo ponto, dentro da figura", () => {
    for (const look of LOOKS) {
      const { w, h } = sizeOf(look);
      for (const p of [{ x: 0, y: 0 }, { x: PITCH_W, y: PITCH_H }, { x: 170, y: 450 }, { x: 903.5, y: 12 }]) {
        const s = toPicture(p, look);
        expect(s.x >= 0 && s.x <= w && s.y >= 0 && s.y <= h).toBe(true);
        const back = toPitch(s, look);
        expect(back.x).toBeCloseTo(p.x, 6);
        expect(back.y).toBeCloseTo(p.y, 6);
        const v = unturn(turn({ x: 3, y: -7 }, look), look);
        expect([v.x, v.y]).toEqual([3, -7]);
      }
    }
  });
  it("eu sempre ataco pra direita (deitado) ou pra cima (em pé)", () => {
    for (const look of LOOKS) {
      const goal = toPicture({ x: look.side === "home" ? PITCH_W : 0, y: PITCH_H / 2 }, look);
      const mine = toPicture({ x: look.side === "home" ? 0 : PITCH_W, y: PITCH_H / 2 }, look);
      if (look.standing) expect(goal.y).toBeLessThan(mine.y);
      else expect(goal.x).toBeGreaterThan(mine.x);
    }
  });
  it("é girar, nunca espelhar: quem está à esquerda do ataque continua à esquerda", () => {
    for (const look of LOOKS) {
      const a = turn({ x: 1, y: 0 }, look);
      const b = turn({ x: 0, y: 1 }, look);
      expect(a.x * b.y - a.y * b.x).toBe(1);
    }
  });
});

describe("puxar e soltar", () => {
  it("puxar pra trás manda pra frente, em qualquer jeito de olhar", () => {
    for (const look of LOOKS) {
      // The finger goes left (lying) or down (standing) on the screen: the button goes towards the rival's goal.
      const pull = unturn(look.standing ? { x: 0, y: 100 } : { x: -100, y: 0 }, look);
      const v = flickFrom(pull)!;
      expect(Math.sign(v.vx)).toBe(look.side === "home" ? 1 : -1);
      expect(Math.abs(v.vy)).toBeLessThan(1e-9);
    }
  });
  it("perto demais cancela, longe demais não dá mais força", () => {
    expect(flickFrom({ x: PULL_MIN - 1, y: 0 })).toBeNull();
    expect(flickFrom({ x: 0, y: 0 })).toBeNull();
    expect([powerOf({ x: PULL_MAX, y: 0 }), powerOf({ x: 0, y: PULL_MAX * 5 })]).toEqual([1, 1]);
    expect(flickFrom({ x: -900, y: 0 })!.vx).toBeCloseTo(MAX_SPEED, 6);
  });
  it("perto da borda da tela a força toda vem antes: sempre dá pra chutar forte", () => {
    expect(roomToEdge({ x: 50, y: 300 }, { x: 40, y: 300 }, 360, 650)).toBe(50);
    expect(roomToEdge({ x: 50, y: 300 }, { x: 60, y: 300 }, 360, 650)).toBe(310);
    expect(roomToEdge({ x: 180, y: 600 }, { x: 190, y: 610 }, 360, 650)).toBeCloseTo(50 * Math.SQRT2, 6);
    expect(roomToEdge({ x: 180, y: 600 }, { x: 180, y: 600 }, 360, 650)).toBe(Infinity);
    expect([fullPull(Infinity), fullPull(110), fullPull(3)]).toEqual([PULL_MAX, 110, PULL_MIN * 2]);
    expect(powerOf({ x: 110, y: 0 }, fullPull(110))).toBe(1);
    expect(flickFrom({ x: -110, y: 0 }, fullPull(110))!.vx).toBeCloseTo(MAX_SPEED, 6);
    expect(powerOf({ x: PULL_MIN, y: 0 }, fullPull(3))).toBe(0);
  });
  it("pega o meu botão mais perto do dedo, nunca o do rival", () => {
    const t = kickOff("home");
    expect(grab(t, "home", { x: 435, y: 330 })).toBe(2);
    expect(grab(t, "home", { x: 600, y: 150 })).toBeNull();
    expect(grab(t, "away", { x: 600, y: 150 })).toBe(8);
    expect(grab(t, "home", { x: 500, y: 60 })).toBeNull();
  });
});

describe("a linha da mira", () => {
  const empty = (ball = { x: 900, y: 600 }): Table => ({ buttons: Array.from({ length: 10 }, (_, i) => (i === 0 ? { x: 200, y: 320 } : { x: 60 + i * 60, y: 40 })), ball });
  it("sozinho, vai até onde o botão para de verdade", () => {
    const v = { vx: 800, vy: 0 };
    const real = playFlick(empty(), { button: 0, ...v }).table.buttons[0].x - 200;
    expect(Math.abs(reachOf(800) - real)).toBeLessThan(6);
    const line = aimLine(empty(), 0, v);
    expect([Math.round(line.to.x), line.hits]).toEqual([Math.round(200 + reachOf(800)), null]);
  });
  it("para na primeira coisa do caminho e diz o que é", () => {
    const ball = aimLine(empty({ x: 400, y: 320 }), 0, { vx: 1200, vy: 0 });
    expect([ball.hits, ball.to.x]).toEqual(["ball", 400 - 39]);
    const t = empty({ x: 500, y: 320 });
    t.buttons[7] = { x: 350, y: 330 };
    expect(aimLine(t, 0, { vx: 1200, vy: 0 }).hits).toBe("rival");
    t.buttons[3] = { x: 290, y: 320 };
    expect(aimLine(t, 0, { vx: 1200, vy: 0 }).hits).toBe("mate");
    expect(aimLine(t, 0, { vx: -1200, vy: 0 }).hits).toBe("keeper");
  });
  it("não passa da borda", () => {
    expect(aimLine(empty(), 0, { vx: 0, vy: 1500 }).to.y).toBe(PITCH_H - 27);
  });
});
