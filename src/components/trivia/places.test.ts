import { describe, expect, it } from "vitest";
import { places, placesBefore } from "./places";

const p = (id: string, score: number, gain = 0) => ({ id, score, gain });
const short = (list: { player: { id: string }; place: number; moved: number }[]) => list.map((x) => [x.player.id, x.place, x.moved]);

describe("placar da Trivia", () => {
  it("ordena pelos pontos, com o mesmo lugar pra quem empata", () => {
    expect(short(places([p("a", 5), p("b", 9), p("c", 9), p("d", 1)]))).toEqual([["b", 1, 0], ["c", 1, 0], ["a", 3, 0], ["d", 4, 0]]);
  });
  it("conta quantos lugares cada um subiu ou caiu na última pergunta", () => {
    const now = [p("a", 1000), p("b", 1700, 900), p("c", 900)];
    expect(short(placesBefore(now))).toEqual([["a", 1, 0], ["c", 2, 0], ["b", 3, 0]]);
    expect(short(places(now))).toEqual([["b", 1, 2], ["a", 2, -1], ["c", 3, -1]]);
  });
  it("na primeira pergunta todo mundo sai do mesmo lugar", () => {
    expect(short(places([p("a", 0), p("b", 800, 800)]))).toEqual([["b", 1, 0], ["a", 2, -1]]);
  });
});
