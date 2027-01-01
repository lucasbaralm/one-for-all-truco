import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GAMES } from "../src/lib/games";
import { HISTORY_PREFIX } from "../src/lib/matchHistory";
import BotaoRoom from "./botao";
import ConchavoRoom from "./conchavo";
import DamasRoom from "./damas";
import MemoriaRoom from "./memoria";
import MinasRoom from "./minas";
import MinigolfeRoom from "./minigolfe";
import RabiscoRoom from "./rabisco";
import SinucaRoom from "./sinuca";
import TriviaRoom from "./trivia";
import { makeHarness, stubSupabase } from "./test-utils";
import VinteumRoom from "./vinteum";

// The same contract for the rooms built on SeatRoom, with each game's real rules.

const ROOMS = { rabisco: RabiscoRoom, conchavo: ConchavoRoom, memoria: MemoriaRoom, damas: DamasRoom, minas: MinasRoom, vinteum: VinteumRoom, botao: BotaoRoom, sinuca: SinucaRoom, minigolfe: MinigolfeRoom, trivia: TriviaRoom } as const;
type Id = keyof typeof ROOMS;
type View = { state: { phase: string; hostId: string; players: { id: string; connected: boolean }[] }; now: number };

describe.each(Object.keys(ROOMS) as Id[])("sala de %s", (game) => {
  beforeEach(() => {
    vi.useFakeTimers();
    stubSupabase([]);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const make = (opts = {}) => makeHarness(ROOMS[game] as typeof MemoriaRoom, { game, ...opts });

  it("dois entram, o host começa, e cada um recebe a sua visão com o relógio do servidor", async () => {
    const h = make();
    const [ana, bia] = [await h.connect("ana"), await h.connect("bia")];
    await h.say(ana, { type: "join" });
    await h.say(bia, { type: "join" });
    await h.say(bia, { type: "start" });
    expect(bia.last<{ error: string }>("error")?.error).toBe("not_host");
    await h.say(ana, { type: "start" });
    for (const c of [ana, bia]) {
      const v = c.last<View>("state")!;
      expect([v.state.phase === "lobby", v.state.hostId, v.state.players.map((p) => p.id)]).toEqual([false, "ana", ["ana", "bia"]]);
      expect(v.now).toBeTypeOf("number");
    }
  });

  it("a sala cheia deixa o próximo só assistindo", async () => {
    const h = make();
    for (let i = 0; i < GAMES[game].max!; i++) await h.say(await h.connect(`p${i}`), { type: "join" });
    const late = await h.connect("tarde");
    await h.say(late, { type: "join" });
    expect(late.last<{ error: string }>("error")?.error).toBe("room_full");
  });

  it("volta do armazenamento com a partida no lugar; um estado de outra versão vira sala nova", async () => {
    const h = make();
    for (const n of ["ana", "bia"]) await h.say(await h.connect(n), { type: "join" });
    await h.say([...h.conns.values()][0], { type: "start" });
    const saved = h.store.get("state") as { version: number; phase: string } | undefined;
    const key = saved ? "state" : [...h.store.keys()].find((k) => (h.store.get(k) as { version?: number } | null)?.version !== undefined)!;
    const state = structuredClone(h.store.get(key)) as { version: number; phase: string };

    const again = make({ storage: { [key]: state } });
    await again.server.onStart!();
    const back = (await again.connect("ana")).last<View>("state")!;
    expect([back.state.phase, back.state.players.map((p) => p.connected)]).toEqual([state.phase, [false, false]]);

    const old = make({ storage: { [key]: { ...state, version: -1 } } });
    await old.server.onStart!();
    expect((await old.connect("ana")).last<View>("state")!.state).toMatchObject({ phase: "lobby", players: [] });
  });

  it("mensagem torta não derruba a sala", async () => {
    const h = make();
    const ana = await h.connect("ana");
    await h.say(ana, { type: "join" });
    for (const m of [{ type: "nada" }, { type: "start", x: 1 }, { type: "move" }, { type: "flick" }, { type: "reply" }, { type: "flip", at: "a" }, { type: "bet", amount: -5 }, { type: "open", at: 1e9 }, { type: "ink", op: null }, { type: "pick" }, { type: "guess" }]) await h.say(ana, m);
    expect(ana.last<View>("state")!.state.players).toHaveLength(1);
    expect(ana.closed).toEqual([]);
  });

  it("o prefixo do histórico é o do catálogo", () => {
    const room = new (ROOMS[game] as unknown as new (r: object) => { historyPrefix(): string })(makeHarness(MemoriaRoom).server.room);
    expect(room.historyPrefix()).toBe(HISTORY_PREFIX[game]);
  });
});
