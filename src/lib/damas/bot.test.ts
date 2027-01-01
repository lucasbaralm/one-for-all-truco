import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { Board, Piece, Side, applyMove, countOf, legalMoves, other, squareName, startBoard } from "./board";
import { LEVEL, chooseMove, evaluate } from "./bot";
import type { BotLevel } from "./engine";

const at = (name: string) => (8 - Number(name[1])) * 8 + "abcdefgh".indexOf(name[0]);
const board = (pieces: Record<string, Piece>): Board => {
  const b: Board = Array.from({ length: 64 }, () => 0);
  for (const [sq, p] of Object.entries(pieces)) b[at(sq)] = p;
  return b;
};
const LEVELS: BotLevel[] = ["easy", "medium", "hard"];

/** Plays to the end (or to 160 moves); returns who has more on the board. */
function duel(white: BotLevel, black: BotLevel, seed: number): Side | null {
  const rng = mulberry32(seed);
  let b = startBoard();
  let side: Side = "white";
  for (let i = 0; i < 160; i++) {
    if (legalMoves(b, side).length === 0) return other(side);
    b = applyMove(b, chooseMove(b, side, side === "white" ? white : black, rng));
    side = other(side);
  }
  const lead = evaluate(b, "white");
  return lead > 150 ? "white" : lead < -150 ? "black" : null;
}

describe("o bot de Damas", () => {
  it("só faz lances válidos, em qualquer nível e do começo ao fim", () => {
    for (const level of LEVELS) {
      const rng = mulberry32(11);
      let b = startBoard();
      let side: Side = "white";
      for (let i = 0; i < 70; i++) {
        const legal = legalMoves(b, side);
        if (legal.length === 0) break;
        const m = chooseMove(b, side, level, rng);
        expect(legal).toContainEqual(m);
        b = applyMove(b, m);
        side = other(side);
      }
    }
  }, 60_000);

  it("ganha quando dá pra ganhar no lance, travando a última peça do rival", () => {
    // While b6 and c5 stay where they are, a7 has nowhere to go: moving any other piece wins at once.
    const stuck = board({ a7: 3, b6: 1, c5: 1, g1: 1, h2: 1 });
    const wins = legalMoves(stuck, "white").filter((m) => legalMoves(applyMove(stuck, m), "black").length === 0);
    expect(wins.length).toBeGreaterThan(0);
    expect(wins.length).toBeLessThan(legalMoves(stuck, "white").length);
    for (const level of ["medium", "hard"] as const) {
      const m = chooseMove(stuck, "white", level, () => 0.5);
      expect(legalMoves(applyMove(stuck, m), "black")).toHaveLength(0);
    }
  });

  it("não entrega peça de graça: o difícil foge do ataque", () => {
    // c3 to d4 would be captured by e5 for nothing.
    const b = board({ c3: 1, g1: 1, e5: 3, h8: 3, f6: 3 });
    const m = chooseMove(b, "white", "hard", () => 0.5);
    expect(squareName(m.path[0])).not.toBe("d4");
  });

  it("quem está na frente não fica dando voltas: evita a posição que já apareceu", () => {
    const b = board({ a1: 2, c1: 2, h8: 4 });
    const free = chooseMove(b, "white", "medium", () => 0.5);
    const key = applyMove(b, free).join("");
    const again = chooseMove(b, "white", "medium", () => 0.5, (after) => (after.join("") === key ? 5 : 0));
    expect(applyMove(b, again).join("")).not.toBe(key);
  });

  it("o difícil ganha do fácil com folga", () => {
    let hard = 0;
    const games = 8;
    for (let seed = 1; seed <= games; seed++) {
      const white = seed % 2 === 0;
      if (duel(white ? "hard" : "easy", white ? "easy" : "hard", seed) === (white ? "white" : "black")) hard++;
    }
    expect(hard).toBeGreaterThanOrEqual(7);
  }, 60_000);

  it("um lance cabe no orçamento, mesmo no meio do jogo", () => {
    const rng = mulberry32(4);
    let b = startBoard();
    let side: Side = "white";
    const times: number[] = [];
    for (let i = 0; i < 40 && legalMoves(b, side).length > 0; i++) {
      const t0 = performance.now();
      const m = chooseMove(b, side, "hard", rng);
      times.push(performance.now() - t0);
      b = applyMove(b, m);
      side = other(side);
    }
    const typical = [...times].sort((x, y) => x - y)[Math.floor(times.length / 2)];
    // Loose on purpose (the machine may be busy): the budget in positions is what really limits it.
    expect(typical).toBeLessThan(600);
    expect(LEVEL.hard.nodes).toBeLessThanOrEqual(30_000);
    expect(countOf(b, "white") + countOf(b, "black")).toBeLessThan(24);
  }, 60_000);
});
