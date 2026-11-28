import { describe, expect, it } from "vitest";
import { chooseBotMove } from "./bot";
import { IN_BASE, LudoColor } from "./board";
import { LudoState, createLobby, joinLobby, legalMoves, startGame } from "./engine";
import { mulberry32 } from "../random";

// The bots' AI (bot.ts) deciding in hand-built positions. The exact weights
// may change; what is fixed here is the ORDER of priority that gives meaning to
// each bot's level.

/**\n * Ready match: red's turn, die `dice`, pieces exactly as requested\n * (colors that do not appear in `pieces` stay out of the match).\n */
function position(pieces: Partial<Record<LudoColor, number[]>>, dice: number): LudoState {
  let s = createLobby();
  for (const color of Object.keys(pieces) as LudoColor[]) {
    const r = joinLobby(s, { id: color, name: color }, color);
    if (!r.ok) throw new Error(r.error);
    s = r.state;
  }
  const started = startGame(s, () => 0);
  if (!started.ok) throw new Error(started.error);
  const state = started.state;
  return {
    ...state,
    phase: "moving",
    dice,
    turn: state.players.findIndex((p) => p.color === "red"),
    players: state.players.map((p) => ({ ...p, pieces: pieces[p.color] ?? p.pieces })),
  };
}

const ALWAYS = () => 0.5;

describe("escolhas básicas", () => {
  it("sem jogada possível não escolhe nada; com uma só, escolhe ela (em qualquer nível)", () => {
    const none = position({ red: [IN_BASE, IN_BASE, IN_BASE, IN_BASE], blue: [10, IN_BASE, IN_BASE, IN_BASE] }, 3);
    const one = position({ red: [10, IN_BASE, IN_BASE, IN_BASE], blue: [30, IN_BASE, IN_BASE, IN_BASE] }, 3);
    for (const level of ["easy", "medium", "hard"] as const) {
      expect(chooseBotMove(none, level, ALWAYS)).toBeNull();
      expect(chooseBotMove(one, level, ALWAYS)).toBe(0);
    }
  });

  it("nunca escolhe uma peça que não pode andar, em milhares de posições aleatórias", () => {
    const rng = mulberry32(77);
    const colors: LudoColor[] = ["red", "green", "blue", "yellow"];
    for (let i = 0; i < 1500; i++) {
      const pieces: Partial<Record<LudoColor, number[]>> = {};
      for (const c of colors) pieces[c] = Array.from({ length: 4 }, () => (rng() < 0.3 ? IN_BASE : Math.floor(rng() * 57)));
      const s = position(pieces, 1 + Math.floor(rng() * 6));
      const legal = new Set(legalMoves(s).map((m) => m.piece));
      for (const level of ["easy", "medium", "hard"] as const) {
        const choice = chooseBotMove(s, level, rng);
        if (legal.size === 0) expect(choice).toBeNull();
        else expect(legal.has(choice!), `${level} escolheu peça ilegal`).toBe(true);
      }
    }
  });
});

describe("nível fácil", () => {
  it("joga qualquer peça possível ao acaso (todas aparecem)", () => {
    const s = position({ red: [10, 20, 30, IN_BASE], blue: [45, IN_BASE, IN_BASE, IN_BASE] }, 2);
    const rng = mulberry32(5);
    const counts = new Map<number, number>();
    for (let i = 0; i < 600; i++) {
      const piece = chooseBotMove(s, "easy", rng)!;
      counts.set(piece, (counts.get(piece) ?? 0) + 1);
    }
    expect([...counts.keys()].sort()).toEqual([0, 1, 2]);
    for (const n of counts.values()) expect(n).toBeGreaterThan(130); // ≈ 200 each
  });
});

describe("níveis médio e difícil — prioridades", () => {
  for (const level of ["medium", "hard"] as const) {
    describe(level, () => {
      it("tirar peça da base com 6 vale mais que andar com outra", () => {
        const s = position({ red: [IN_BASE, 10, IN_BASE, IN_BASE], blue: [40, IN_BASE, IN_BASE, IN_BASE] }, 6);
        expect([0, 2, 3]).toContain(chooseBotMove(s, level, mulberry32(1)));
      });

      it("chegar em casa vale mais que andar", () => {
        const s = position({ red: [53, 10, IN_BASE, IN_BASE], blue: [40, IN_BASE, IN_BASE, IN_BASE] }, 3);
        expect(chooseBotMove(s, level, mulberry32(2))).toBe(0);
      });

      it("capturar uma peça adversária vale mais que andar", () => {
        // red 17 + 3 = ring square 20 = blue at progress 46 (alone, not on a safe square)
        const s = position({ red: [17, 30, IN_BASE, IN_BASE], blue: [46, IN_BASE, IN_BASE, IN_BASE] }, 3);
        expect(chooseBotMove(s, level, mulberry32(3))).toBe(0);
      });

      it("prefere cair numa casa segura (estrela) a andar numa casa comum", () => {
        // 5 + 3 = 8 (red's star); the other piece would only land on a common square
        const s = position({ red: [5, 20, IN_BASE, IN_BASE], blue: [IN_BASE, IN_BASE, IN_BASE, IN_BASE] }, 3);
        for (let seed = 0; seed < 25; seed++) expect(chooseBotMove(s, level, mulberry32(seed))).toBe(0);
      });

      it("não captura em casa segura (não há o que capturar ali) — joga normal", () => {
        // red's star = square 8; blue at progress 34 is also on square 8
        const s = position({ red: [5, 30, IN_BASE, IN_BASE], blue: [34, IN_BASE, IN_BASE, IN_BASE] }, 3);
        const choice = chooseBotMove(s, level, mulberry32(4));
        expect([0, 1]).toContain(choice);
      });
    });
  }
});

describe("nível difícil — enxerga o perigo", () => {
  it("foge com a peça que está na mira de um adversário", () => {
    // blue at progress 44 is on ring square 18, 2 squares behind the red piece at 20
    const s = position({ red: [20, 30, IN_BASE, IN_BASE], blue: [44, IN_BASE, IN_BASE, IN_BASE] }, 5);
    for (let seed = 0; seed < 30; seed++) expect(chooseBotMove(s, "hard", mulberry32(seed))).toBe(0);
  });

  it("não para logo na frente de um adversário quando tem outra jogada segura", () => {
    // blue on square 12 (progress 38): moving 10→14 would leave the piece 2 squares ahead of it (common square);
    // the other one (28→32) stays far from everyone
    const s = position({ red: [10, 28, IN_BASE, IN_BASE], blue: [38, IN_BASE, IN_BASE, IN_BASE] }, 4);
    for (let seed = 0; seed < 30; seed++) expect(chooseBotMove(s, "hard", mulberry32(seed))).toBe(1);
  });

  it("ficar em barreira (duas peças juntas) conta como seguro", () => {
    // the piece at 20 moving 4 joins the one at 24 (common square) and both are protected, even
    // with blue right behind (square 18); moving the one at 24 would leave the one at 20 alone in the line of fire
    const s = position({ red: [20, 24, IN_BASE, IN_BASE], blue: [44, IN_BASE, IN_BASE, IN_BASE] }, 4);
    for (let seed = 0; seed < 30; seed++) expect(chooseBotMove(s, "hard", mulberry32(seed))).toBe(0);
  });
});
