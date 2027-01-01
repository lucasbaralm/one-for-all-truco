import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FIELDS, type MinasState, type MinasView, TIMING } from "../src/lib/minas/engine";
import MinasRoom from "./minas";
import { type FakeConn, makeHarness, stubSupabase } from "./test-utils";

let history: { room_id: string; winner_name: string; players_summary: { name: string; score: number }[] }[];
beforeEach(() => {
  history = [];
  stubSupabase(history);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const viewOf = (c: FakeConn) => c.last<{ state: MinasView }>("state")!.state;

async function table(names = ["Ana", "Bia"], storage?: Record<string, unknown>) {
  const h = makeHarness(MinasRoom, { game: "minas", storage });
  const conns: Record<string, FakeConn> = {};
  for (const n of names) {
    conns[n] = await h.connect(n);
    await h.say(conns[n], { type: "join", name: n });
  }
  /** What only the server knows. */
  const secret = () => h.store.get("state") as MinasState;
  return { ...h, conns, secret };
}
async function playing(names?: string[]) {
  const t = await table(names);
  await t.say(t.conns.Ana, { type: "set_field", field: "small" });
  await t.say(t.conns.Ana, { type: "start" });
  vi.advanceTimersByTime(TIMING.COUNTDOWN_MS);
  const me = (n: string) => t.secret().players.find((p) => p.id === n)!;
  const next = (n: string, mine: boolean) => t.secret().mines.findIndex((m, i) => m === mine && !me(n).open[i] && !me(n).flags.includes(i));
  return { ...t, me, next };
}

describe("sala do Campo Minado", () => {
  it("o que chega pra rival e pra quem assiste nunca diz onde estão as minas nem o que a outra pessoa abriu", async () => {
    const t = await playing();
    const eva = await t.connect("Eva");
    await t.say(eva, { type: "join", name: "Eva" });
    expect(eva.last("error")).toMatchObject({ error: "game_in_progress" });
    const born = viewOf(t.conns.Bia).squares;
    for (const c of [t.conns.Bia, eva]) c.sent.length = 0;

    await t.say(t.conns.Ana, { type: "open", at: t.next("Ana", false) });
    await t.say(t.conns.Ana, { type: "flag", at: t.next("Ana", true) });
    await t.say(t.conns.Ana, { type: "open", at: t.next("Ana", true) });
    await t.say(t.conns.Ana, { type: "open", at: 0 }); // stuck: only Ana hears it
    expect(t.conns.Ana.last("error")).toMatchObject({ error: "stuck" });

    for (const [c, squares] of [[t.conns.Bia, born], [eva, ""]] as const) {
      expect(c.sent.length).toBeGreaterThan(0);
      for (const m of c.sent) {
        expect(m.type).toBe("state");
        expect(Object.keys(m).sort()).toEqual(["now", "state", "type"]);
        const v = m.state as MinasView;
        expect(Object.keys(v).sort()).toEqual(
          ["phase", "players", "hostId", "field", "squares", "minesLeft", "startAt", "events", "eventSeq", "winnerId", "standings", "tookMs", "gameNumber"].sort()
        );
        expect(v.squares).toBe(squares);
        expect(v.minesLeft).toBe(FIELDS.small.mines);
        for (const p of v.players) expect(Object.keys(p).filter((k) => !["id", "name", "avatarUrl", "bot", "connected", "percent", "booms", "stuckUntil"].includes(k))).toEqual([]);
        for (const e of v.events) expect(Object.keys(e).filter((k) => k !== "t" && k !== "p")).toEqual([]);
      }
    }
    // Ana sees her own: the flag, the mine she stepped on, and nothing else about the mines.
    expect([...viewOf(t.conns.Ana).squares].filter((c) => "fxmw".includes(c)).sort()).toEqual(["f", "x"]);
  });

  it("partida até o fim: histórico com prefixo e quanto cada um abriu, e as minas aparecem", async () => {
    const t = await playing();
    await t.say(t.conns.Bia, { type: "open", at: t.next("Bia", false) });
    while (t.secret().phase === "playing") await t.say(t.conns.Ana, { type: "open", at: t.next("Ana", false) });
    await vi.advanceTimersByTimeAsync(10);
    const bia = viewOf(t.conns.Bia);
    expect([bia.phase, bia.winnerId]).toEqual(["game_over", "Ana"]);
    expect([...bia.squares].filter((c) => c === "m")).toHaveLength(FIELDS.small.mines);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ room_id: "MINAS:ABCD", winner_name: "Ana" });
    expect(history[0].players_summary[0]).toEqual({ name: "Ana", score: 100 });
    expect(history[0].players_summary[1].score).toBe(t.secret().standings![1].percent);

    await t.say(t.conns.Bia, { type: "rematch" });
    expect([viewOf(t.conns.Ana).phase, viewOf(t.conns.Ana).squares]).toEqual(["lobby", ""]);
  });

  it("recarregar a página devolve o mesmo campo, com tudo que eu já tinha aberto", async () => {
    const t = await playing();
    await t.say(t.conns.Bia, { type: "open", at: t.next("Bia", false) });
    const before = viewOf(t.conns.Bia).squares;
    t.drop(t.conns.Bia);
    expect(viewOf(t.conns.Ana).players[1].connected).toBe(false);
    const again = await t.connect("Bia");
    await t.say(again, { type: "join", name: "Bia" });
    expect([viewOf(again).squares, viewOf(t.conns.Ana).players[1].connected]).toEqual([before, true]);
  });

  it("servidor reiniciado: a partida continua; um estado de outra versão vira sala nova", async () => {
    const t = await playing();
    await t.say(t.conns.Ana, { type: "open", at: t.next("Ana", false) });
    const saved = structuredClone(t.secret());
    const back = makeHarness(MinasRoom, { game: "minas", storage: { state: saved } });
    await back.server.onStart!();
    const ana = await back.connect("Ana");
    await back.say(ana, { type: "join", name: "Ana" });
    expect([viewOf(ana).phase, viewOf(ana).squares]).toEqual(["playing", viewOf(t.conns.Ana).squares]);

    const old = makeHarness(MinasRoom, { game: "minas", storage: { state: { ...saved, version: 0 } } });
    await old.server.onStart!();
    expect(viewOf(await old.connect("Ana")).phase).toBe("lobby");
  });

  it("os bots jogam sozinhos pelo relógio da sala, e param quando não tem ninguém", async () => {
    const t = await table(["Ana"]);
    await t.say(t.conns.Ana, { type: "add_bot", level: "hard" });
    await t.say(t.conns.Ana, { type: "start" });
    vi.advanceTimersByTime(TIMING.COUNTDOWN_MS + 20_000);
    const percent = viewOf(t.conns.Ana).players[1].percent;
    expect(percent).toBeGreaterThan(viewOf(t.conns.Ana).players[0].percent);
    t.drop(t.conns.Ana);
    const frozen = t.secret().players[1].open.filter(Boolean).length;
    vi.advanceTimersByTime(60_000);
    expect(t.secret().players[1].open.filter(Boolean)).toHaveLength(frozen);
  });
});
