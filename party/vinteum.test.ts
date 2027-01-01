import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VinteumState, VinteumView } from "../src/lib/vinteum/engine";
import { type FakeConn, makeHarness, stubSupabase } from "./test-utils";
import VinteumRoom from "./vinteum";

const history: { room_id: string; winner_name: string; players_summary: { name: string; score: number }[] }[] = [];
beforeEach(() => {
  history.length = 0;
  stubSupabase(history);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const view = (c: FakeConn) => c.last<{ state: VinteumView }>("state")!.state;
const secret = (h: { store: Map<string, unknown> }) => h.store.get("state") as VinteumState;

async function table() {
  const h = makeHarness(VinteumRoom, { game: "vinteum" });
  const [ana, bia, zeca] = [await h.connect("ana"), await h.connect("bia"), await h.connect("zeca")];
  await h.say(ana, { type: "join" });
  await h.say(bia, { type: "join" });
  await h.say(ana, { type: "set_rounds", rounds: 5 });
  await h.say(ana, { type: "start" });
  return { h, ana, bia, zeca };
}
/** Deals until nobody has a natural, so that there is always something to decide. */
async function playing() {
  for (;;) {
    const t = await table();
    await t.h.say(t.ana, { type: "bet", amount: 10 });
    await t.h.say(t.bia, { type: "bet", amount: 25 });
    if (view(t.ana).phase === "playing" && view(t.ana).players.every((p) => !p.done)) return t;
  }
}

describe("sala do 21", () => {
  it("a carta virada da banca e o baralho não saem do servidor: nem pra quem joga, nem pra quem assiste", async () => {
    const { h, ana, bia, zeca } = await playing();
    const hidden = secret(h).house[1];
    for (const c of [ana, bia, zeca]) {
      const states = c.sent.filter((m) => m.type === "state").map((m) => m.state as VinteumView);
      expect(states.length).toBeGreaterThan(0);
      for (const s of states) {
        expect(Object.keys(s)).not.toContain("deck");
        expect(s.house.slice(1).every((x) => x === null)).toBe(true);
      }
      expect(view(c).house).toEqual([secret(h).house[0], null]);
    }
    await h.say(ana, { type: "stand" });
    await h.say(bia, { type: "stand" });
    expect(view(zeca).phase).toBe("result");
    expect(view(zeca).house[1]).toBe(hidden);
  });

  it("quem assiste não aposta nem joga, e ninguém joga pelo outro", async () => {
    const { h, ana, zeca } = await playing();
    await h.say(zeca, { type: "hit", playerId: "ana" });
    expect(zeca.last("error")).toMatchObject({ error: "out" });
    await h.say(zeca, { type: "start" });
    expect(zeca.last("error")).toMatchObject({ error: "not_host" });
    expect(view(ana).players.find((p) => p.id === "ana")!.cards).toHaveLength(2);
  });

  it("vai até o fim sozinha e grava o histórico com as fichas de cada um", async () => {
    const { ana } = await table();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(view(ana).phase).toBe("game_over");
    expect(history).toHaveLength(1);
    const v = view(ana);
    expect(history[0].room_id).toBe("VINTEUM:ABCD");
    expect(history[0].winner_name).toBe(v.standings![0].name);
    expect(history[0].players_summary).toEqual(v.standings!.map((s) => ({ name: s.name, score: s.chips })));
  });

  it("volta do armazenamento no meio da partida; estado de outra versão vira sala nova", async () => {
    const { h } = await playing();
    const saved = structuredClone(secret(h));
    const again = makeHarness(VinteumRoom, { game: "vinteum", storage: { state: saved } });
    await again.server.onStart!();
    const ana = await again.connect("ana");
    expect(view(ana).phase).toBe("playing");
    expect(view(ana).players.every((p) => !p.connected)).toBe(true);
    await again.say(ana, { type: "join" });
    expect(view(ana).players.find((p) => p.id === "ana")!.connected).toBe(true);
    await again.say(ana, { type: "stand" });
    expect(ana.last("error")).toBeUndefined();

    const old = makeHarness(VinteumRoom, { game: "vinteum", storage: { state: { ...saved, version: 0 } } });
    await old.server.onStart!();
    expect(view(await old.connect("ana"))).toMatchObject({ phase: "lobby", players: [] });
  });
});
