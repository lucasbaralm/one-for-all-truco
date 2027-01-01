import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MemoriaState, MemoriaView } from "../src/lib/memoria/engine";
import { TIMING } from "../src/lib/memoria/timing";
import MemoriaRoom from "./memoria";
import { FakeConn, makeHarness, stubSupabase } from "./test-utils";

// The real Memória room server with fake connections: what matters here is that no card that is down can be read by
// anybody, that the room remembers the match, and what goes to the history.

let history: { room_id: string; winner_name: string; players_summary: { name: string; score: number }[] }[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  history = [];
  stubSupabase(history);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Harness = ReturnType<typeof makeHarness>;
const view = (c: FakeConn) => c.last<{ state: MemoriaView }>("state")!.state;
const secret = (h: Harness) => (h.server as unknown as { controller: { state: MemoriaState } }).controller.state;
const lastError = (c: FakeConn) => c.last<{ error: string }>("error")?.error;

async function match(extra: object[] = []) {
  const h = makeHarness(MemoriaRoom, { game: "memoria" });
  const ana = await h.connect("Ana");
  const bia = await h.connect("Bia");
  await h.say(ana, { type: "join", name: "x" });
  await h.say(bia, { type: "join", name: "x" });
  await h.say(ana, { type: "set_pairs", pairs: 8 });
  for (const m of extra) await h.say(ana, m);
  await h.say(ana, { type: "start" });
  const conn = () => (secret(h).players[secret(h).turn].id === "Ana" ? ana : bia);
  return { ...h, h, ana, bia, conn };
}
const pairAt = (s: MemoriaState) => {
  const a = s.taken.findIndex((t) => t === null);
  return [a, s.board.findIndex((f, i) => i !== a && f === s.board[a])];
};
const missAt = (s: MemoriaState) => {
  const down = s.board.flatMap((_, i) => (s.taken[i] === null ? [i] : []));
  return [down[0], down.find((i) => s.board[i] !== s.board[down[0]])!];
};

describe("segredos", () => {
  it("nenhuma mensagem leva a figura de uma carta virada para baixo, nem a memória dos bots", async () => {
    const m = await match([{ type: "add_bot", level: "hard" }]);
    const zeca = await m.connect("Zeca"); // only watching
    // The table as the server had it at each message (compared below with what each connection received).
    for (let i = 0; i < 40 && secret(m.h).phase === "playing"; i++) {
      const s = secret(m.h);
      const who = s.players[s.turn];
      if (!who.bot && s.open.length === 0) {
        const [a, b] = i % 3 === 0 ? pairAt(s) : missAt(s);
        await m.say(m.conn(), { type: "flip", at: a });
        await m.say(m.conn(), { type: "flip", at: b });
      }
      await vi.advanceTimersByTimeAsync(TIMING.MISS_MS);
    }
    const { board } = secret(m.h);
    expect(Object.keys(secret(m.h).memory)).toEqual(["bot:1"]);
    for (const c of [m.ana, m.bia, zeca]) {
      const states = c.sent.filter((x) => x.type === "state") as unknown as { state: MemoriaView }[];
      expect(states.length).toBeGreaterThan(20);
      for (const { state } of states) {
        expect(Object.keys(state)).not.toContain("board");
        expect(JSON.stringify(state)).not.toMatch(/memory|"board"/);
        state.faces.forEach((face, i) => {
          const up = state.taken[i] !== null || state.open.includes(i);
          expect(face).toBe(up ? board[i] : null);
        });
        // The events must not tell it either: only a pair already made names its face.
        for (const e of state.events) if (e.t === "pair") expect(state.faces).toContain(e.face);
      }
    }
  });
});

describe("a partida na sala", () => {
  it("só quem está na vez vira, os dois veem a mesma mesa, e quem assiste não joga", async () => {
    const m = await match();
    const now = m.conn();
    const other = now === m.ana ? m.bia : m.ana;
    await m.say(other, { type: "flip", at: 0 });
    expect(lastError(other)).toBe("not_your_turn");
    const zeca = await m.connect("Zeca");
    await m.say(zeca, { type: "join", name: "Zeca" });
    expect(lastError(zeca)).toBe("game_in_progress");
    await m.say(zeca, { type: "flip", at: 0 });
    expect(lastError(zeca)).toBe("not_your_turn");
    await m.say(now, { type: "flip", at: 0 });
    expect(view(m.ana).faces).toEqual(view(m.bia).faces);
    expect(view(zeca).faces).toEqual(view(m.bia).faces);
    expect([view(now).canFlip, view(other).canFlip, view(zeca).canFlip]).toEqual([true, false, false]);
  });

  it("até o fim: vai para o histórico com os pares de cada um, uma vez só", async () => {
    const m = await match();
    while (secret(m.h).phase === "playing") {
      const [a, b] = pairAt(secret(m.h));
      const c = m.conn();
      await m.say(c, { type: "flip", at: a });
      await m.say(c, { type: "flip", at: b });
      await vi.advanceTimersByTimeAsync(TIMING.PAIR_MS);
    }
    const winner = view(m.ana).winnerId!;
    expect(history).toEqual([{ room_id: "MEMORIA:ABCD", winner_name: winner, players_summary: [{ name: winner, score: 8 }, { name: winner === "Ana" ? "Bia" : "Ana", score: 0 }] }]);
    await m.say(m.bia, { type: "rematch" });
    expect([view(m.ana).phase, view(m.ana).pairs]).toEqual(["lobby", 8]);
    expect(history).toHaveLength(1);
  });

  it("a sala volta do armazenamento com a mesma mesa, e um estado de outra versão vira sala vazia", async () => {
    const m = await match();
    const [a, b] = pairAt(secret(m.h));
    await m.say(m.conn(), { type: "flip", at: a });
    await m.say(m.conn(), { type: "flip", at: b });
    const saved = structuredClone(Object.fromEntries(m.store));

    const back = makeHarness(MemoriaRoom, { game: "memoria", storage: saved });
    await back.server.onStart!();
    expect(secret(back).players.every((p) => !p.connected)).toBe(true);
    const ana = await back.connect("Ana");
    await back.say(ana, { type: "join", name: "Ana" });
    expect([view(ana).phase, view(ana).taken.filter(Boolean).length]).toEqual(["playing", 2]);
    await vi.advanceTimersByTimeAsync(TIMING.PAIR_MS);
    expect(view(ana).open).toEqual([]);

    const key = Object.keys(saved).find((k) => (saved[k] as MemoriaState)?.board)!;
    const old = makeHarness(MemoriaRoom, { game: "memoria", storage: { [key]: { ...(saved[key] as object), version: 0 } } });
    await old.server.onStart!();
    expect([secret(old).phase, secret(old).players]).toEqual(["lobby", []]);
  });

  it("quem caiu é pulado; com a sala vazia, a mesa espera", async () => {
    const m = await match();
    const first = m.conn();
    const other = first === m.ana ? m.bia : m.ana;
    m.drop(first);
    await vi.advanceTimersByTimeAsync(TIMING.DISCONNECTED_MS);
    expect(view(other).canFlip).toBe(true);
    m.drop(other);
    const turn = secret(m.h).turn;
    await vi.advanceTimersByTimeAsync(10 * TIMING.FLIP_MS);
    expect(secret(m.h).turn).toBe(turn);
  });
});
