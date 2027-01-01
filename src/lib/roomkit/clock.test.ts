import { describe, expect, it } from "vitest";
import { START_CLOCK, estimate, readClock } from "./clock";

describe("relógio do servidor visto da tela", () => {
  const read = (readings: [server: number, local: number][]) => readings.reduce((c, [s, l]) => readClock(c, s, l), START_CLOCK);

  it("em produção o ritmo é 1, mesmo com mensagens atrasadas ou coladas", () => {
    expect(read([[1000, 50], [1310, 510], [1650, 700]]).rate).toBe(1);
    expect(read([[1000, 50], [2700, 1200], [3100, 2100]]).rate).toBe(1);
  });
  it("nos testes acelerados descobre o ritmo e não se confunde com uma mensagem atrasada", () => {
    const c = read([[4000, 0], [8000, 1000], [10_000, 1540], [12_400, 2100]]);
    expect(c.rate).toBe(4);
    expect(estimate(c, 2600)).toBe(14_400);
  });
  it("se o relógio volta atrás, a medida recomeça sem perder o ritmo", () => {
    const c = read([[4000, 0], [8000, 1000], [500, 1500]]);
    expect([c.rate, c.first]).toEqual([4, { server: 500, local: 1500 }]);
  });
});
