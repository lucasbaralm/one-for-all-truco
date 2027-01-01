import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { Board, Piece, applyMove, countOf, isDark, landing, legalMoves, other, squareName, startBoard } from "./board";
import type { Side } from "./board";

const at = (name: string) => (8 - Number(name[1])) * 8 + "abcdefgh".indexOf(name[0]);
const board = (pieces: Record<string, Piece>): Board => {
  const b: Board = Array.from({ length: 64 }, () => 0);
  for (const [sq, p] of Object.entries(pieces)) {
    if (!isDark(at(sq))) throw new Error(`${sq} é uma casa clara`);
    b[at(sq)] = p;
  }
  return b;
};
const moves = (b: Board, side: Side) => legalMoves(b, side).map((m) => [squareName(m.from), ...m.path.map(squareName)].join("-")).sort();

describe("o tabuleiro", () => {
  it("12 peças de cada lado, só em casas escuras, e 7 lances de abertura", () => {
    const b = startBoard();
    expect([countOf(b, "white"), countOf(b, "black")]).toEqual([12, 12]);
    expect(b.every((p, sq) => p === 0 || isDark(sq))).toBe(true);
    expect(legalMoves(b, "white")).toHaveLength(7);
    expect(legalMoves(b, "black")).toHaveLength(7);
  });
  it("os nomes das casas vão e voltam", () => {
    for (let sq = 0; sq < 64; sq++) expect(at(squareName(sq))).toBe(sq);
    expect(squareName(56)).toBe("a1");
  });
});

describe("andar", () => {
  it("a pedra anda uma casa pra frente; a dama, quantas quiser em qualquer diagonal", () => {
    expect(moves(board({ c3: 1 }), "white")).toEqual(["c3-b4", "c3-d4"]);
    expect(moves(board({ c5: 3 }), "black")).toEqual(["c5-b4", "c5-d4"]);
    expect(moves(board({ a1: 2 }), "white")).toHaveLength(7);
    expect(moves(board({ d4: 2, f6: 1 }), "white").filter((m) => m.startsWith("d4"))).not.toContain("d4-g7");
  });
});

describe("capturar", () => {
  it("é obrigatório, e a pedra captura pra trás também", () => {
    expect(moves(board({ c3: 1, d4: 3, a1: 1 }), "white")).toEqual(["c3-e5"]);
    expect(moves(board({ c5: 1, d4: 3 }), "white")).toEqual(["c5-e3"]);
  });
  it("lei da maioria: entre capturar uma ou duas, tem que ser duas", () => {
    // c3 can take d4 (and then f6), or b4 alone.
    expect(moves(board({ c3: 1, d4: 3, f6: 3, b4: 3 }), "white")).toEqual(["c3-e5-g7"]);
  });
  it("a dama captura de longe e escolhe onde pousar", () => {
    expect(moves(board({ a1: 2, d4: 3 }), "white")).toEqual(["a1-e5", "a1-f6", "a1-g7", "a1-h8"]);
  });
  it("não pula duas peças coladas, nem a própria", () => {
    expect(moves(board({ a1: 2, d4: 3, e5: 3 }), "white")).not.toContain("a1-f6");
    expect(moves(board({ c3: 1, d4: 1 }), "white")).not.toContain("c3-e5");
  });
  it("a mesma peça não é pulada duas vezes, e as capturadas só saem no fim", () => {
    const b = board({ c3: 1, d4: 3, d6: 3, b6: 3, b4: 3 });
    const all = legalMoves(b, "white");
    expect(all.every((m) => m.captured.length === 4 && new Set(m.captured).size === 4)).toBe(true);
    // A full circle: it lands where it started.
    expect(all.some((m) => landing(m) === m.from)).toBe(true);
    const after = applyMove(b, all.find((m) => landing(m) === m.from)!);
    expect([after[at("c3")], countOf(after, "black")]).toEqual([1, 0]);
  });
});

describe("virar dama", () => {
  it("só quem TERMINA o lance na última linha", () => {
    expect(applyMove(board({ c7: 1 }), legalMoves(board({ c7: 1 }), "white")[0]).filter((p) => p === 2)).toHaveLength(1);
    // Passes through d8 and comes back capturing: stays a man.
    const b = board({ b6: 1, c7: 3, e7: 3 });
    const [m] = legalMoves(b, "white");
    expect([squareName(m.from), ...m.path.map(squareName)]).toEqual(["b6", "d8", "f6"]);
    expect(applyMove(b, m)[at("f6")]).toBe(1);
  });
});

describe("partidas ao acaso", () => {
  it("nunca aparecem peças do nada, e só o lado que jogou se mexe", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const rng = mulberry32(seed);
      let b = startBoard();
      let side: Side = "white";
      for (let i = 0; i < 150; i++) {
        const options = legalMoves(b, side);
        if (options.length === 0) break;
        const m = options[Math.floor(rng() * options.length)];
        const next = applyMove(b, m);
        expect(countOf(next, side)).toBe(countOf(b, side));
        expect(countOf(next, other(side))).toBe(countOf(b, other(side)) - m.captured.length);
        expect(next.every((p, sq) => p === 0 || isDark(sq))).toBe(true);
        b = next;
        side = other(side);
      }
    }
  });
});
