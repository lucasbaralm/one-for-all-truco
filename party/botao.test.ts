import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TIMING } from "../src/lib/botao/engine";
import type { BotaoState, BotaoView } from "../src/lib/botao/engine";
import BotaoRoom from "./botao";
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

const harness = (storage?: Record<string, unknown>) => makeHarness(BotaoRoom, { game: "botao", storage });
type H = ReturnType<typeof harness>;
const view = (c: { last<T>(t: string): T | undefined }) => c.last<{ state: BotaoView; now: number }>("state")!.state;

async function match(h: H, goals = 1) {
  const ana = await h.connect("Ana");
  const bia = await h.connect("Bia");
  await h.say(ana, { type: "join" });
  await h.say(bia, { type: "join" });
  await h.say(ana, { type: "set_target", goals });
  await h.say(ana, { type: "start" });
  return { ana, bia };
}
/** Puts the ball in front of the goal of whoever does not have the turn. */
function readyToScore(h: H) {
  const ctl = (h.server as unknown as { controller: { state: BotaoState } }).controller;
  const s = ctl.state;
  const home = s.turn === "home";
  const button = home ? 0 : 5;
  const x = (n: number) => (home ? n : 1000 - n);
  const buttons = s.table.buttons.map((b, i) => (i === button ? { x: x(850), y: 250 } : b));
  ctl.state = { ...s, table: { buttons, ball: { x: x(900), y: 250 } } };
  return { who: home ? "Ana" : "Bia", button, vx: home ? 1400 : -1400 };
}

describe("sala do Futebol de Botão", () => {
  it("o peteleco de um chega igual pros dois e pra quem assiste, com o relógio do servidor", async () => {
    const h = harness();
    const { ana, bia } = await match(h, 3);
    const zeca = await h.connect("Zeca");
    const turn = view(ana).turn;
    const [who, other] = turn === "home" ? [ana, bia] : [bia, ana];
    await h.say(other, { type: "flick", button: turn === "home" ? 7 : 2, vx: 900, vy: 0 });
    expect(other.last("error")).toMatchObject({ error: "not_your_turn" });
    expect(view(ana).replay).toBeNull();
    await h.say(who, { type: "flick", button: turn === "home" ? 2 : 7, vx: turn === "home" ? 900 : -900, vy: 0 });
    expect(view(ana).replay).toMatchObject({ no: 1, flick: { button: turn === "home" ? 2 : 7 } });
    expect(view(bia)).toEqual(view(ana));
    expect(view(zeca)).toEqual(view(ana));
    await h.say(who, { type: "flick", button: turn === "home" ? 2 : 7, vx: 900, vy: 0 });
    expect(who.last("error")).toMatchObject({ error: "wait" });
    expect(ana.last<{ now: number }>("state")!.now).toBe(Date.now());
  });

  it("vitória: grava os gols de cada um", async () => {
    const h = harness();
    const { ana, bia } = await match(h);
    const shot = readyToScore(h);
    await h.say(shot.who === "Ana" ? ana : bia, { type: "flick", button: shot.button, vx: shot.vx, vy: 0 });
    expect(view(ana)).toMatchObject({ phase: "game_over", winnerId: shot.who });
    await vi.advanceTimersByTimeAsync(0);
    expect(history).toEqual([
      { room_id: "BOTAO:ABCD", winner_name: shot.who, players_summary: [{ name: shot.who, score: 1 }, { name: shot.who === "Ana" ? "Bia" : "Ana", score: 0 }] },
    ]);
  });

  it("empate: a linha do histórico diz Empate", async () => {
    const h = harness();
    const { ana } = await match(h);
    // Nobody flicks: every turn runs out, the golden goal ones too.
    await vi.advanceTimersByTimeAsync(TIMING.AIM_MS * 85);
    expect(view(ana)).toMatchObject({ phase: "game_over", winnerId: null });
    expect(history).toEqual([{ room_id: "BOTAO:ABCD", winner_name: "Empate", players_summary: [{ name: "Ana", score: 0 }, { name: "Bia", score: 0 }] }]);
  });

  it("a sala volta do armazenamento com a mesa onde estava", async () => {
    const h = harness();
    const { ana } = await match(h, 3);
    const saved = view(ana);
    const again = harness(Object.fromEntries(h.store));
    await again.server.onStart!();
    const back = await again.connect("Ana");
    await again.say(back, { type: "join" });
    expect(view(back)).toMatchObject({ phase: "playing", table: saved.table, turn: saved.turn });
    expect(view(back).players.map((p) => p.connected)).toEqual([true, false]);
  });
});
