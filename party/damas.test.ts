import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DamasRoom from "./damas";
import { FakeConn, makeHarness, stubSupabase } from "./test-utils";
import type { Board, Piece } from "../src/lib/damas/board";
import { type DamasState, type DamasView, createLobby } from "../src/lib/damas/engine";
import { TIMING } from "../src/lib/damas/timing";

// Damas room server with fake connections: the verified identity plays, the moves only go to whoever has the turn, and
// wins and draws reach the history.

let history: { room_id: string; winner_name: string; players_summary: { name: string; score: number }[] }[] = [];
beforeEach(() => {
  history = [];
  stubSupabase(history);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const at = (name: string) => (8 - Number(name[1])) * 8 + "abcdefgh".indexOf(name[0]);
const board = (pieces: Record<string, Piece>): Board => {
  const b: Board = Array.from({ length: 64 }, () => 0);
  for (const [sq, p] of Object.entries(pieces)) b[at(sq)] = p;
  return b;
};
const view = (c: FakeConn) => c.last<{ state: DamasView }>("state")!.state;

/** Ana (host) and Bia playing; `on` puts another board on the table, with white to move. */
async function table(on?: Partial<DamasState>) {
  const h = makeHarness(DamasRoom, { game: "damas" });
  const ana = await h.connect("Ana");
  const bia = await h.connect("Bia");
  await h.say(ana, { type: "join", name: "Rainha" });
  await h.say(bia, { type: "join", name: "Bia" });
  await h.say(ana, { type: "start" });
  const ctl = (h.server as unknown as { controller: { state: DamasState } }).controller;
  ctl.state = { ...ctl.state, whiteId: "Ana", ...on };
  return { ...h, ana, bia, ctl };
}

describe("sala de Damas", () => {
  it("o nome é o da identidade, e o terceiro só assiste", async () => {
    const h = await table();
    expect(view(h.ana).players.map((p) => p.name)).toEqual(["Ana", "Bia"]);
    const caio = await h.connect("Caio");
    await h.say(caio, { type: "join", name: "Caio" });
    expect(caio.last("error")).toMatchObject({ error: "game_in_progress" });
    expect(view(caio)).toMatchObject({ mySide: null, moves: [] });
    await h.say(caio, { type: "move", from: at("c3"), path: [at("d4")] });
    expect(caio.last("error")).toMatchObject({ error: "not_your_turn" });
  });

  it("os lances possíveis só vão pra quem tem a vez", async () => {
    const h = await table();
    await h.say(h.ana, { type: "move", from: at("c3"), path: [at("d4")] });
    expect(view(h.ana).moves).toEqual([]);
    expect(view(h.bia).moves).toHaveLength(7);
    expect(view(h.bia).last).toEqual({ from: at("c3"), path: [at("d4")], captured: [] });
    await h.say(h.ana, { type: "move", from: at("d4"), path: [at("e5")] });
    expect(h.ana.last("error")).toMatchObject({ error: "not_your_turn" });
  });

  it("vitória vai pro histórico, com as peças que sobraram", async () => {
    const h = await table({ board: board({ c3: 1, a1: 1, d4: 3 }) });
    await h.say(h.ana, { type: "move", from: at("c3"), path: [at("e5")] });
    await vi.waitFor(() => expect(history).toHaveLength(1));
    expect(history[0]).toEqual({ room_id: "DAMAS:ABCD", winner_name: "Ana", players_summary: [{ name: "Ana", score: 2 }, { name: "Bia", score: 0 }] });
  });

  it("empate vai pro histórico como Empate", async () => {
    const h = await table({ board: board({ a1: 2, h8: 4, b8: 4, c1: 2 }), quiet: 39 });
    await h.say(h.ana, { type: "move", from: at("c1"), path: [at("d2")] });
    await vi.waitFor(() => expect(history).toHaveLength(1));
    expect(history[0]).toMatchObject({ winner_name: "Empate", players_summary: [{ name: "Ana", score: 2 }, { name: "Bia", score: 2 }] });
    expect(view(h.bia)).toMatchObject({ phase: "game_over", winnerId: null, reason: "quiet" });
  });

  it("quem ficou só pode pedir a vitória depois de um minuto", async () => {
    vi.useFakeTimers();
    const h = await table();
    h.drop(h.bia);
    await h.say(h.ana, { type: "claim" });
    expect(h.ana.last("error")).toMatchObject({ error: "still_waiting" });
    vi.advanceTimersByTime(TIMING.AWAY_MS);
    await h.say(h.ana, { type: "claim" });
    expect(view(h.ana)).toMatchObject({ phase: "game_over", winnerId: "Ana", reason: "away" });
  });

  it("depois de reiniciar o servidor a partida continua, e a espera do abandono recomeça", async () => {
    const h = await table();
    await h.say(h.ana, { type: "move", from: at("c3"), path: [at("d4")] });
    const again = makeHarness(DamasRoom, { game: "damas", storage: Object.fromEntries(h.store) });
    await again.server.onStart!();
    const ana = await again.connect("Ana");
    await again.say(ana, { type: "join", name: "Ana" });
    expect(view(ana)).toMatchObject({ phase: "playing", moveNo: 1, mySide: "white", turn: "black" });
    expect(view(ana).players.map((p) => p.connected)).toEqual([true, false]);
    await again.say(ana, { type: "claim" });
    expect(ana.last("error")).toMatchObject({ error: "still_waiting" });
  });

  it("um estado salvo de outra versão das regras volta pra sala de espera", async () => {
    const h = makeHarness(DamasRoom, { game: "damas", storage: { state: { ...createLobby(), version: 0, phase: "playing" } } });
    await h.server.onStart!();
    const ana = await h.connect("Ana");
    expect(view(ana).phase).toBe("lobby");
  });
});
