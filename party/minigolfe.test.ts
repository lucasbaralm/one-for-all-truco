import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MinigolfeState, type MinigolfeView, TIMING, currentHole } from "../src/lib/minigolfe/engine";
import MinigolfeRoom from "./minigolfe";
import { makeHarness, stubSupabase } from "./test-utils";

let history: { room_id: string; winner_name: string; players_summary: { name: string; score: number }[] }[] = [];
beforeEach(() => {
  history = [];
  vi.useFakeTimers();
  stubSupabase(history);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const harness = (storage?: Record<string, unknown>) => makeHarness(MinigolfeRoom, { game: "minigolfe", storage });
type H = ReturnType<typeof harness>;
const view = (c: { last<T>(t: string): T | undefined }) => c.last<{ state: MinigolfeView; now: number }>("state")!.state;

async function match(h: H) {
  const ana = await h.connect("Ana");
  const bia = await h.connect("Bia");
  await h.say(ana, { type: "join" });
  await h.say(bia, { type: "join" });
  await h.say(ana, { type: "set_holes", holes: 3 });
  await h.say(ana, { type: "start" });
  return { ana, bia };
}
/** Puts somebody's ball next to the cup. */
function nextToTheCup(h: H, id: string) {
  const ctl = (h.server as unknown as { controller: { state: MinigolfeState } }).controller;
  const { cup } = currentHole(ctl.state);
  ctl.state = { ...ctl.state, players: ctl.state.players.map((p) => (p.id === id ? { ...p, ball: { x: cup.x - 60, y: cup.y } } : p)) };
}
const clockOf = (c: Parameters<typeof view>[0]) => Date.now() - view(c).startedAt;

describe("sala do Minigolfe", () => {
  it("duas tacadas ao mesmo tempo chegam iguais pros dois e pra quem assiste", async () => {
    const h = harness();
    const { ana, bia } = await match(h);
    const zeca = await h.connect("Zeca");
    await vi.advanceTimersByTimeAsync(500);
    await h.say(ana, { type: "putt", vx: 400, vy: 30, at: clockOf(ana) - 40 });
    await h.say(bia, { type: "putt", vx: 300, vy: -90, at: clockOf(bia) });
    await h.say(zeca, { type: "putt", vx: 300, vy: 0, at: 0 });
    expect(zeca.last("error")).toMatchObject({ error: "not_in_room" });
    expect(view(ana).players.map((p) => [p.rolling, p.roll!.vx, p.roll!.at])).toEqual([[true, 400, 460], [true, 300, 500]]);
    expect(view(bia)).toEqual(view(ana));
    expect(view(zeca)).toEqual(view(ana));
    expect(view(ana)).toMatchObject({ now: Date.now(), rate: 1 });
    await h.say(ana, { type: "putt", vx: 400, vy: 0, at: clockOf(ana) });
    expect(ana.last("error")).toMatchObject({ error: "wait" });
    const ends = view(ana).players.map((p) => p.roll!.end);
    await vi.advanceTimersByTimeAsync(9500);
    expect(view(bia).players.map((p) => p.ball)).toEqual(ends);
  });

  it("vitória: grava as tacadas do campo inteiro", async () => {
    const h = harness();
    const { ana, bia } = await match(h);
    for (let hole = 0; hole < 3; hole++) {
      nextToTheCup(h, "Ana");
      await h.say(ana, { type: "putt", vx: 250, vy: 0, at: clockOf(ana) });
      await vi.advanceTimersByTimeAsync(3000);
      expect(view(ana).players[0]).toMatchObject({ done: true, holed: true, strokes: 1 });
      await vi.advanceTimersByTimeAsync(TIMING.HOLE_MS - 3000);
      expect(view(bia).phase).toBe("card");
      await h.say(ana, { type: "ready" });
      await h.say(bia, { type: "ready" });
    }
    expect(view(bia)).toMatchObject({ phase: "game_over", winnerId: "Ana" });
    await vi.advanceTimersByTimeAsync(0);
    expect(history).toEqual([{ room_id: "MINIGOLFE:ABCD", winner_name: "Ana", players_summary: [{ name: "Ana", score: 3 }, { name: "Bia", score: 24 }] }]);
  });

  it("empate: a linha do histórico diz Empate", async () => {
    const h = harness();
    const { ana } = await match(h);
    await vi.advanceTimersByTimeAsync((TIMING.HOLE_MS + TIMING.CARD_MS) * 3);
    expect(view(ana)).toMatchObject({ phase: "game_over", winnerId: null });
    expect(history).toEqual([{ room_id: "MINIGOLFE:ABCD", winner_name: "Empate", players_summary: [{ name: "Ana", score: 24 }, { name: "Bia", score: 24 }] }]);
  });

  it("a sala volta do armazenamento com a bola onde estava, até no meio de uma tacada", async () => {
    const h = harness();
    const { ana } = await match(h);
    await h.say(ana, { type: "putt", vx: 300, vy: 20, at: 0 });
    const { end } = view(ana).players[0].roll!;
    const again = harness(Object.fromEntries(h.store));
    await again.server.onStart!();
    const back = await again.connect("Ana");
    await again.say(back, { type: "join" });
    expect(view(back)).toMatchObject({ phase: "playing", course: view(ana).course });
    expect(view(back).players.map((p) => p.connected)).toEqual([true, false]);
    await vi.advanceTimersByTimeAsync(9500);
    expect(view(back).players[0]).toMatchObject({ rolling: false, ball: end, strokes: 1 });
  });
});
