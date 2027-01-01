import { describe, expect, it } from "vitest";
import { Board, Piece, startBoard } from "./board";
import {
  DamasState,
  QUIET_LIMIT,
  Result,
  addBot,
  canStart,
  claimWin,
  createLobby,
  joinLobby,
  playMove,
  playerOfSide,
  removePlayer,
  resign,
  returnToLobby,
  setBotLevel,
  setPlayerConnected,
  sideOfPlayer,
  startGame,
  toView,
} from "./engine";
import { TIMING } from "./timing";

const at = (name: string) => (8 - Number(name[1])) * 8 + "abcdefgh".indexOf(name[0]);
const board = (pieces: Record<string, Piece>): Board => {
  const b: Board = Array.from({ length: 64 }, () => 0);
  for (const [sq, p] of Object.entries(pieces)) b[at(sq)] = p;
  return b;
};
const good = (r: Result): DamasState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const error = (r: Result) => (r.ok ? null : r.error);
const seat = (s: DamasState, id: string) => good(joinLobby(s, { id, name: id }));
const lobby = () => seat(seat(createLobby(), "ana"), "bia");
/** Ana plays white. */
const match = (patch: Partial<DamasState> = {}): DamasState => ({ ...good(startGame(lobby(), () => 0)), ...patch });
const move = (s: DamasState, id: string, ...squares: string[]) => playMove(s, id, at(squares[0]), squares.slice(1).map(at));

describe("a mesa", () => {
  it("duas vagas: o terceiro só assiste, e quem volta fica com a sua", () => {
    const s = lobby();
    expect(s.hostId).toBe("ana");
    expect(error(joinLobby(s, { id: "caio", name: "caio" }))).toBe("room_full");
    const gone = setPlayerConnected(s, "bia", false, 500);
    expect(gone.players[1]).toMatchObject({ connected: false, awaySince: 500 });
    expect(seat(gone, "bia").players[1]).toMatchObject({ connected: true, awaySince: 0 });
    expect(setPlayerConnected(s, "bia", true, 9)).toBe(s);
    expect(error(joinLobby(match(), { id: "caio", name: "caio" }))).toBe("game_in_progress");
  });

  it("um bot ocupa a outra vaga; o host nunca é o bot", () => {
    const s = good(addBot(seat(createLobby(), "ana"), "hard"));
    expect(s.players[1]).toMatchObject({ id: "bot:1", bot: "hard", connected: true });
    expect(canStart(s)).toBe(true);
    expect(error(addBot(s, "easy"))).toBe("room_full");
    expect(good(setBotLevel(s, "bot:1", "easy")).players[1].name).not.toBe(s.players[1].name);
    expect(error(setBotLevel(s, "ana", "easy"))).toBe("not_a_bot");
    expect(error(addBot(createLobby(), "expert" as never))).toBe("bad_level");
    expect(removePlayer(s, "ana", 0).hostId).toBeNull();
  });

  it("não começa com uma pessoa só", () => {
    expect(error(startGame(seat(createLobby(), "ana"), () => 0))).toBe("not_enough_players");
  });

  it("a primeira cor é sorteada e troca a cada revanche, com o placar da sala", () => {
    expect(good(startGame(lobby(), () => 0)).whiteId).toBe("ana");
    expect(good(startGame(lobby(), () => 0.9)).whiteId).toBe("bia");
    const over = good(resign(match(), "bia"));
    const again = good(startGame(returnToLobby(over), () => 0));
    expect(again.whiteId).toBe("bia");
    expect(again.players.map((p) => p.wins)).toEqual([1, 0]);
    expect(again.gameNumber).toBe(2);
    expect(again.board).toEqual(startBoard());
    // Somebody new took the place of who had white: a new draw.
    const other = seat(returnToLobby(setPlayerConnected(over, "ana", false, 1)), "caio");
    expect(["bia", "caio"]).toContain(good(startGame(other, () => 0)).whiteId);
  });
});

describe("os lances", () => {
  it("as claras começam, e a vez alterna", () => {
    const s = match();
    expect([sideOfPlayer(s, "ana"), sideOfPlayer(s, "bia"), sideOfPlayer(s, "caio")]).toEqual(["white", "black", null]);
    expect(error(move(s, "bia", "b6", "a5"))).toBe("not_your_turn");
    const next = good(move(s, "ana", "c3", "d4"));
    expect(next.turn).toBe("black");
    expect(playerOfSide(next, next.turn)!.id).toBe("bia");
    expect(next.events).toEqual([{ t: "move", p: "ana", side: "white", from: at("c3"), to: at("d4"), captured: 0, crowned: false }]);
    expect(next.last).toEqual({ from: at("c3"), path: [at("d4")], captured: [] });
  });

  it("recusa lance errado, peça do outro e fugir da captura", () => {
    const s = match();
    for (const m of [["c3", "c4"], ["c3", "e5"], ["b6", "a5"], ["d4", "e5"], ["b2", "c3"]]) expect(error(move(s, "ana", ...m))).toBe("illegal_move");
    const forced = match({ board: board({ c3: 1, a1: 1, d4: 3, h8: 3 }) });
    expect(error(move(forced, "ana", "a1", "b2"))).toBe("must_capture");
    expect(error(playMove(createLobby(), "ana", 0, [1]))).toBe("not_playing");
  });

  it("uma captura de duas tem que ser feita inteira, pelo caminho certo", () => {
    const s = match({ board: board({ c3: 1, d4: 3, f6: 3, a7: 3 }) });
    expect(error(move(s, "ana", "c3", "e5"))).toBe("must_capture");
    const next = good(move(s, "ana", "c3", "e5", "g7"));
    expect(next.events[0]).toMatchObject({ captured: 2, to: at("g7") });
    expect(toView(next, "ana").left).toEqual({ white: 1, black: 1 });
  });

  it("avisa quando vira dama", () => {
    const next = good(move(match({ board: board({ c7: 1, h4: 3 }) }), "ana", "c7", "b8"));
    expect(next.events[0]).toMatchObject({ crowned: true });
    expect(next.board[at("b8")]).toBe(2);
  });
});

describe("como acaba", () => {
  it("vence quem tira a última peça ou deixa o outro sem jogada", () => {
    const last = good(move(match({ board: board({ c3: 1, d4: 3 }) }), "ana", "c3", "e5"));
    expect(last).toMatchObject({ phase: "game_over", winnerId: "ana", reason: "stuck" });
    expect(last.players.map((p) => p.wins)).toEqual([1, 0]);
    // a7 can neither walk to b6 nor jump over it, with c5 taken.
    const stuck = good(move(match({ board: board({ a7: 3, b6: 1, c5: 1, g1: 1 }) }), "ana", "g1", "f2"));
    expect(stuck).toMatchObject({ phase: "game_over", winnerId: "ana", reason: "stuck" });
    expect(toView(stuck, "bia").left.black).toBe(1);
  });

  it("40 lances só com damas e sem captura: empate (20 de cada lado)", () => {
    const s = match({ board: board({ a1: 2, c1: 2, h8: 4, b8: 4 }), quiet: QUIET_LIMIT - 1 });
    const end = good(move(s, "ana", "c1", "d2"));
    expect(end).toMatchObject({ phase: "game_over", winnerId: null, reason: "quiet" });
    expect(end.players.map((p) => p.wins)).toEqual([0, 0]);
    // A man's step starts the count again, and so does a capture.
    expect(good(move(match({ board: board({ c3: 1, h8: 4 }), quiet: QUIET_LIMIT - 1 }), "ana", "c3", "b4"))).toMatchObject({ phase: "playing", quiet: 0 });
    expect(good(move(match({ board: board({ a1: 2, d4: 4, b8: 4 }), quiet: QUIET_LIMIT - 1 }), "ana", "a1", "e5")).quiet).toBe(0);
  });

  it("o aviso de empate aparece na metade do caminho", () => {
    const b = board({ a1: 2, h8: 4, a7: 3 });
    expect(toView(match({ board: b, quiet: QUIET_LIMIT / 2 - 1 }), "ana").drawIn).toBeNull();
    expect(toView(match({ board: b, quiet: QUIET_LIMIT / 2 }), "ana").drawIn).toBe(20);
  });

  it("a mesma posição pela terceira vez: empate", () => {
    let s = match({ board: board({ c1: 2, b8: 4 }), seen: {} });
    const lap = [["ana", "c1", "d2"], ["bia", "b8", "a7"], ["ana", "d2", "c1"], ["bia", "a7", "b8"]] as const;
    let plies = 0;
    while (s.phase === "playing" && plies < 20) {
      const [id, from, to] = lap[plies % 4];
      s = good(move(s, id, from, to));
      plies++;
    }
    expect(s).toMatchObject({ winnerId: null, reason: "repeat" });
    expect(plies).toBe(9);
  });

  it("desistir dá a vitória pro outro, na vez de qualquer um", () => {
    expect(good(resign(match(), "bia"))).toMatchObject({ phase: "game_over", winnerId: "ana", reason: "resigned" });
    expect(good(resign(match(), "ana"))).toMatchObject({ winnerId: "bia" });
    expect(error(resign(match(), "caio"))).toBe("not_in_room");
    expect(error(resign(lobby(), "ana"))).toBe("not_playing");
  });

  it("vitória por abandono só depois de um minuto fora", () => {
    const s = match();
    expect(error(claimWin(s, "ana", 999_999))).toBe("still_waiting");
    const gone = removePlayer(s, "bia", 1000);
    expect(gone.players).toHaveLength(2);
    expect(error(claimWin(gone, "ana", 1000 + TIMING.AWAY_MS - 1))).toBe("still_waiting");
    expect(good(claimWin(gone, "ana", 1000 + TIMING.AWAY_MS))).toMatchObject({ winnerId: "ana", reason: "away" });
    expect(error(claimWin(gone, "caio", 999_999))).toBe("not_in_room");
  });
});

describe("o que cada um vê", () => {
  it("só quem joga recebe os lances possíveis", () => {
    const s = match();
    expect(toView(s, "ana")).toMatchObject({ mySide: "white", turn: "white" });
    expect(toView(s, "ana").moves).toHaveLength(7);
    expect(toView(s, "bia")).toMatchObject({ mySide: "black", moves: [] });
    expect(toView(s, "caio")).toMatchObject({ mySide: null, moves: [] });
    expect(toView(s, null).moves).toEqual([]);
    expect(toView(lobby(), "ana").mySide).toBeNull();
    expect(toView(good(resign(s, "bia")), "ana").moves).toEqual([]);
  });
});
