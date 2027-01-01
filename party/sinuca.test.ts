import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type SinucaState, type SinucaView, createLobby, newPlayer, startGame } from "../src/lib/sinuca/engine";
import type { Table } from "../src/lib/sinuca/physics";
import SinucaRoom from "./sinuca";
import { type FakeConn, makeHarness, stubSupabase } from "./test-utils";

const put = (balls: Record<number, [number, number]>): Table => Array.from({ length: 16 }, (_, i) => (balls[i] ? { x: balls[i][0], y: balls[i][1] } : null));
const viewOf = (c: FakeConn) => c.last<{ state: SinucaView }>("state")!.state;

/** A saved match with the 8 in front of a pocket, for whoever has the turn. */
function ending(names: string[], over: Partial<SinucaState>): SinucaState {
  const players = names.map((n) => newPlayer({ id: n, name: n, connected: true }));
  const r = startGame({ ...createLobby(), hostId: names[0], players }, () => 0, 0);
  if (!r.ok) throw new Error(r.error);
  return { ...r.state, broken: true, hand: null, group: "solids", table: put({ 0: [200, 200], 8: [80, 80], 9: [800, 100] }), ...over };
}

describe("sala de sinuca", () => {
  let history: { room_id: string; winner_name: string; players_summary: { name: string; score: number }[] }[];
  beforeEach(() => {
    vi.useFakeTimers();
    history = [];
    stubSupabase(history);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const room = async (state?: SinucaState) => {
    const h = makeHarness(SinucaRoom, { game: "sinuca", ...(state ? { storage: { state } } : {}) });
    await h.server.onStart?.();
    return h;
  };

  it("a tacada de um chega igual para o outro e para quem assiste, com o replay", async () => {
    const h = await room();
    const [ana, bia] = [await h.connect("ana"), await h.connect("bia")];
    await h.say(ana, { type: "join" });
    await h.say(bia, { type: "join" });
    await h.say(ana, { type: "start" });
    const fan = await h.connect("fã");
    const s = viewOf(ana);
    const [me, other] = s.players[s.turn].id === "ana" ? [ana, bia] : [bia, ana];
    await h.say(other, { type: "shot", no: 1, vx: 3000, vy: 0 });
    expect(other.last<{ error: string }>("error")?.error).toBe("not_your_turn");
    await h.say(me, { type: "shot", no: 1, vx: 3000, vy: 10, cue: { x: 200, y: 240 } });
    expect(viewOf(me).replay).toMatchObject({ no: 1, shot: { vx: 3000, vy: 10 } });
    expect(viewOf(other)).toEqual(viewOf(me));
    expect(viewOf(fan)).toEqual(viewOf(me));
    // the same tap again is an old shot
    await h.say(me, { type: "shot", no: 1, vx: 3000, vy: 10 });
    expect(me.last<{ error: string }>("error")?.error).toMatch(/wait|not_your_turn/);
    expect(viewOf(me).shotNo).toBe(2);
  });

  it("3 na sala: começar explica que falta um", async () => {
    const h = await room();
    const ana = await h.connect("ana");
    await h.say(ana, { type: "join" });
    for (const n of ["bia", "caio"]) await h.say(await h.connect(n), { type: "join" });
    await h.say(ana, { type: "start" });
    expect(ana.last<{ error: string }>("error")?.error).toBe("odd_players");
  });

  it("histórico: quem ganhou e as bolas de cada um", async () => {
    const h = await room(ending(["ana", "bia"], {}));
    const ana = await h.connect("ana");
    await h.say(ana, { type: "join" });
    await h.say(ana, { type: "shot", no: 1, vx: -700, vy: -700 });
    await vi.advanceTimersByTimeAsync(10);
    expect(viewOf(ana).phase).toBe("game_over");
    expect(history).toEqual([expect.objectContaining({ room_id: "SINUCA:ABCD", winner_name: "ana", players_summary: [{ name: "ana", score: 1 }, { name: "bia", score: 0 }] })]);
  });

  it("histórico: em duplas ganha a dupla", async () => {
    const h = await room(ending(["ana", "bia", "caio", "duda"], {}));
    const ana = await h.connect("ana");
    await h.say(ana, { type: "join" });
    await h.say(ana, { type: "shot", no: 1, vx: -700, vy: -700 });
    await vi.advanceTimersByTimeAsync(10);
    expect(history[0].winner_name).toBe("Dupla ana e caio");
  });

  it("histórico: empate quando ninguém mata mais nada", async () => {
    const h = await room(ending(["ana", "bia"], { dry: 39, table: put({ 0: [300, 250], 1: [500, 250], 9: [600, 400], 8: [800, 100] }) }));
    const ana = await h.connect("ana");
    await h.say(ana, { type: "join" });
    await h.say(ana, { type: "shot", no: 1, vx: -200, vy: 0 });
    await vi.advanceTimersByTimeAsync(10);
    expect(history[0].winner_name).toBe("Empate");
  });
});
