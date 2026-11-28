import { describe, expect, it } from "vitest";
import { FINISHED, IN_BASE, LudoColor } from "./board";
import { LudoState, createLobby, joinLobby, legalMoves, movePiece, passTurn, rollDice, startGame } from "./engine";

// Corner cases of the Ludo rules, one by one (engine.test.ts covers the happy path).

/** Match between the requested colors, red's turn, pieces exactly as requested. */
function game(pieces: Partial<Record<LudoColor, number[]>>, extra: Partial<LudoState> = {}): LudoState {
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
    turn: state.players.findIndex((p) => p.color === "red"),
    players: state.players.map((p) => ({ ...p, pieces: pieces[p.color] ?? p.pieces })),
    ...extra,
  };
}
const must = (r: { ok: true; state: LudoState } | { ok: false; error: string }) => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const roll = (s: LudoState, v: number, id = "red") => must(rollDice(s, id, v));
const move = (s: LudoState, piece: number, id = "red") => must(movePiece(s, id, piece));
const B = IN_BASE;

describe("barreiras", () => {
  it("cair numa barreira adversária não captura ninguém — as peças dividem a casa", () => {
    // ring square 20 = blue at progress 46; two blues there form a barrier
    const s = move(roll(game({ red: [17, B, B, B], blue: [46, 46, B, B] }), 3), 0);
    expect(s.players[0].pieces[0]).toBe(20);
    expect(s.players[1].pieces.slice(0, 2)).toEqual([46, 46]);
    expect(s.lastMove!.captures).toEqual([]);
    expect(s.extraTurn).toBeNull();
    expect(s.players[s.turn].id).toBe("blue"); // the turn passes normally
  });

  it("uma peça solitária na casa ao lado da barreira continua capturável", () => {
    const s = move(roll(game({ red: [17, B, B, B], blue: [46, B, B, B] }), 3), 0);
    expect(s.lastMove!.captures).toHaveLength(1);
  });

  it("duas peças minhas juntas viram barreira pros outros: quem pousa em cima não captura", () => {
    // red in a barrier on square 20; blue (progress 44 = square 18) lands on it with a 2
    const s = move(roll(game({ red: [20, 20, B, B], blue: [44, B, B, B] }, { turn: 1 }), 2, "blue"), 0, "blue"); // blue's turn (index 1)
    expect(s.players[1].pieces[0]).toBe(46);
    expect(s.players.find((p) => p.id === "red")!.pieces.slice(0, 2)).toEqual([20, 20]);
    expect(s.lastMove!.captures).toEqual([]);
  });
});

describe("casas seguras e bases", () => {
  it("sair da base pra uma casa de saída ocupada por um adversário: os dois ficam lá (casa segura)", () => {
    // red's exit is square 0; blue at progress 26 is on it
    const s = move(roll(game({ red: [B, B, B, B], blue: [26, B, B, B] }), 6), 0);
    expect(s.players[0].pieces[0]).toBe(0);
    expect(s.players[1].pieces[0]).toBe(26);
    expect(s.lastMove!.captures).toEqual([]);
  });

  it("peça na reta final não pode ser capturada nem capturar (casas só da própria cor)", () => {
    const s = move(roll(game({ red: [49, B, B, B], blue: [B, B, B, B], green: [B, B, B, B] }), 3), 0);
    expect(s.players[0].pieces[0]).toBe(52); // entered the final stretch
    expect(s.lastMove!.captures).toEqual([]);
  });
});

describe("jogar de novo e três seis", () => {
  it("captura com um 6 mantém a contagem de seis seguidos (o terceiro 6 ainda perde a vez)", () => {
    // 1st 6: leaves the base; 2nd 6: captures; 3rd 6: loses the turn
    let s = game({ red: [B, 14, B, B], blue: [46, B, B, B] });
    s = move(roll(s, 6), 0); // leaves the base (6 no. 1)
    expect(s.sixStreak).toBe(1);
    // piece at 14 + 6 = 20 captures the blue (progress 46 on square 20)
    s = move(roll(s, 6), 1);
    expect(s.lastMove!.captures).toHaveLength(1);
    expect(s.extraTurn).toBe("capture");
    expect(s.sixStreak).toBe(2); // a capture on a 6 does NOT reset the streak
    s = roll(s, 6);
    expect(s.forfeit).toBe(true);
    expect(legalMoves(s)).toEqual([]);
    expect(must(passTurn(s)).players[must(passTurn(s)).turn].id).toBe("blue");
  });

  it("captura num número comum zera a sequência (jogar de novo, mas do zero)", () => {
    let s = game({ red: [B, 17, B, B], blue: [46, B, B, B] });
    s = move(roll(s, 6), 0); // 6 no. 1 (leaves the base)
    s = move(roll(s, 3), 1); // 17 + 3 = 20: captures on a 3
    expect(s.extraTurn).toBe("capture");
    expect(s.sixStreak).toBe(0);
  });

  it("um 6 em que não dá pra mexer nada ainda soma na sequência dos seis", () => {
    // all pieces home except one that needs a 1: the 6 is no use
    let s = game({ red: [FINISHED, FINISHED, FINISHED, 55], blue: [B, B, B, B] });
    s = roll(s, 6);
    expect(legalMoves(s)).toEqual([]);
    s = must(passTurn(s));
    expect(s.extraTurn).toBe("six");
    expect(s.sixStreak).toBe(1);
  });
});

describe("chegar em casa", () => {
  it("exige o número exato: passar do fim não é jogada", () => {
    const s = roll(game({ red: [55, B, B, B], blue: [B, B, B, B] }), 2);
    expect(legalMoves(s)).toEqual([]);
    expect(legalMoves(roll(game({ red: [55, B, B, B], blue: [B, B, B, B] }), 1)).map((m) => m.to)).toEqual([FINISHED]);
  });

  it("peça que já chegou nunca mais é jogável, em nenhum número", () => {
    for (let dice = 1; dice <= 6; dice++) {
      const s = roll(game({ red: [FINISHED, 10, B, B], blue: [B, B, B, B] }), dice);
      expect(legalMoves(s).some((m) => m.piece === 0)).toBe(false);
    }
  });
});

describe("classificação ao fim do jogo", () => {
  it("ordena por peças em casa e, no empate, por quem andou mais", () => {
    const s = move(
      roll(game({ red: [FINISHED, FINISHED, FINISHED, 54], blue: [FINISHED, FINISHED, 40, B], green: [FINISHED, FINISHED, 20, B] }), 2),
      3
    );
    expect(s.phase).toBe("game_over");
    expect(s.standings!.map((x) => x.playerId)).toEqual(["red", "blue", "green"]);
    expect(s.standings!.map((x) => x.finished)).toEqual([4, 2, 2]);
    expect(s.standings![1].progress).toBeGreaterThan(s.standings![2].progress);
  });
});
