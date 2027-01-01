import { describe, expect, it } from "vitest";
import { Board, Piece, applyMove, legalMoves, startBoard } from "./board";
import { createLobby, joinLobby, resign, startGame, toView } from "./engine";
import type { DamasState, Result } from "./engine";
import { hopPieces, isWhole, nextSteps, origins, pathTo, settlePieces, takenBy } from "./steps";
import { endHeadline, endRows, myChips } from "./summary";

const at = (name: string) => (8 - Number(name[1])) * 8 + "abcdefgh".indexOf(name[0]);
const board = (pieces: Record<string, Piece>): Board => {
  const b: Board = Array.from({ length: 64 }, () => 0);
  for (const [sq, p] of Object.entries(pieces)) b[at(sq)] = p;
  return b;
};

describe("jogar passo a passo", () => {
  it("captura dupla: um pouso de cada vez, ou direto no fim", () => {
    const moves = legalMoves(board({ c3: 1, d4: 3, f6: 3 }), "white");
    const from = at("c3");
    expect(origins(moves)).toEqual([from]);
    expect(nextSteps(moves, from, [])).toEqual([at("e5")]);
    expect(isWhole(moves, from, [at("e5")])).toBe(false);
    expect(takenBy(moves, from, [at("e5")])).toEqual([at("d4")]);
    expect(nextSteps(moves, from, [at("e5")])).toEqual([at("g7")]);
    expect(pathTo(moves, from, [], at("g7"))).toEqual([at("e5"), at("g7")]);
    expect(isWhole(moves, from, [at("e5"), at("g7")])).toBe(true);
    expect(pathTo(moves, from, [], at("d2"))).toBeNull();
  });

  it("dois caminhos pro mesmo lugar: tem que escolher o primeiro pouso", () => {
    // c3 to c7, over b4 and b6, or over d4 and d6.
    const moves = legalMoves(board({ c3: 1, d4: 3, d6: 3, b4: 3, b6: 3 }), "white").filter((m) => m.path.length >= 2);
    const short = moves.map((m) => ({ ...m, path: m.path.slice(0, 2), captured: m.captured.slice(0, 2) }));
    expect(new Set(nextSteps(short, at("c3"), []))).toEqual(new Set([at("e5"), at("a5")]));
    expect(pathTo(short, at("c3"), [], at("c7"))).toBeNull();
    expect(pathTo(short, at("c3"), [at("e5")], at("c7"))).toEqual([at("e5"), at("c7")]);
  });

  it("a dama escolhe onde pousar", () => {
    const moves = legalMoves(board({ a1: 2, d4: 3 }), "white");
    expect(nextSteps(moves, at("a1"), [])).toEqual(["e5", "f6", "g7", "h8"].map(at));
  });
});

describe("as peças na tela", () => {
  it("cada peça continua a mesma de um lance pro outro, e as capturadas saem no fim", () => {
    const b = board({ c3: 1, d4: 3, f6: 3, h2: 1 });
    const p0 = settlePieces([], b);
    expect(new Set(p0.map((p) => p.id)).size).toBe(4);
    const mover = p0.find((p) => p.sq === at("c3"))!.id;
    const [m] = legalMoves(b, "white");
    const p1 = hopPieces(p0, m, 0);
    expect(p1.find((p) => p.id === mover)!.sq).toBe(at("e5"));
    expect(p1.filter((p) => p.taken).map((p) => p.sq)).toEqual([at("d4")]);
    const p2 = settlePieces(hopPieces(p1, m, 1), applyMove(b, m));
    expect(p2).toHaveLength(2);
    expect(p2.find((p) => p.id === mover)!.sq).toBe(at("g7"));
    // A new board: nobody is left behind.
    expect(settlePieces(p2, startBoard())).toHaveLength(24);
  });
});

describe("textos do fim", () => {
  const good = (r: Result): DamasState => {
    if (!r.ok) throw new Error(r.error);
    return r.state;
  };
  const start = () => good(startGame(good(joinLobby(good(joinLobby(createLobby(), { id: "Ana", name: "Ana" })), { id: "Bia", name: "Bia" })), () => 0));

  it("fala com quem está olhando", () => {
    const over = good(resign(start(), "Bia"));
    expect(endHeadline(toView(over, "Ana"), "Ana")).toMatchObject({ tone: "win", title: "Você venceu!", subtitle: "por desistência" });
    expect(endHeadline(toView(over, "Bia"), "Bia")).toMatchObject({ tone: "lose", title: "Ana venceu" });
    expect(endHeadline(toView(over, "Caio"), "Caio")).toMatchObject({ tone: "spectator", title: "Ana venceu" });
    expect(endRows(toView(over, "Bia")).map((r) => [r.name, r.rank, r.detail])).toEqual([["Ana", 1, "12 peças"], ["Bia", 2, "12 peças"]]);
    expect(myChips(toView(over, "Bia"))).toEqual(["🎯 0 capturas", "♟️ 0 lances"]);
    expect(myChips(toView(over, "Caio"))).toEqual([]);
  });

  it("sem peças e sem jogada são fins diferentes", () => {
    const end = { ...toView(start(), "Ana"), phase: "game_over" as const, reason: "stuck" as const, winnerId: "Ana" };
    expect(endHeadline({ ...end, left: { white: 3, black: 0 } }, "Ana").subtitle).toBe("todas as peças capturadas");
    expect(endHeadline({ ...end, left: { white: 3, black: 1 } }, "Ana").subtitle).toBe("o outro lado ficou sem jogada");
  });

  it("empate: os dois em primeiro", () => {
    const draw = { ...toView(start(), "Ana"), phase: "game_over" as const, reason: "quiet" as const };
    expect(endHeadline(draw, "Ana")).toMatchObject({ title: "Empate", subtitle: "20 lances de cada lado só com damas, sem captura" });
    expect(endRows(draw).map((r) => r.rank)).toEqual([1, 1]);
  });
});
