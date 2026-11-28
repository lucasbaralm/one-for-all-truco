import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DominoRoom from "./domino";
import { FakeConn, makeHarness, stubSupabase } from "./test-utils";
import type { DominoState, DominoView } from "../src/lib/domino/engine";
import { TIMING } from "../src/lib/domino/timing";
import { tileId } from "../src/lib/domino/tiles";

// Dominoes room server end to end with fake connections: what matters here is what the base
// does not cover: each player gets THEIR view, and the other hands (and the boneyard) never
// leave the server until the end of a hand reveals them.

let history: { room_id: string; winner_name: string; players_summary: { name: string; score: number }[] }[] = [];

beforeEach(() => {
  history = [];
  stubSupabase(history);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const view = (c: FakeConn) => c.last<{ type: string; state: DominoView }>("state")?.state;
const secret = (h: ReturnType<typeof makeHarness>) => (h.server as unknown as { controller: { state: DominoState; resume(): void } }).controller;
const T = tileId;

/** Alice (host) + Bob, match started. */
async function twoHumans() {
  const h = makeHarness(DominoRoom);
  const alice = await h.connect("Alice");
  const bob = await h.connect("Bob");
  await h.say(alice, { type: "join", name: "x" });
  await h.say(bob, { type: "join", name: "Bob" });
  await h.say(alice, { type: "start" });
  return { ...h, alice, bob };
}

/** Does whatever the current player can do (play the first legal tile, draw or pass). */
async function step(h: Awaited<ReturnType<typeof twoHumans>>) {
  const s = secret(h).state;
  if (s.phase !== "playing") return;
  const cur = s.players[s.turn];
  const conn = cur.id === "Alice" ? h.alice : h.bob;
  const v = view(conn)!;
  if (v.legal.length > 0) {
    const m = v.legal[0];
    await h.say(conn, { type: "play", tile: m.tile, side: m.sides[0] });
  } else if (v.canDraw) await h.say(conn, { type: "draw" });
  else await h.say(conn, { type: "pass" });
}

describe("autenticação (a mesma da base dos jogos)", () => {
  it("recusa token que não bate (4001) e avisa quando o Supabase está fora (4002)", async () => {
    const { connect } = makeHarness(DominoRoom);
    expect((await connect("Mallory", "user:Alice")).closed).toEqual([[4001, "unauthorized"]]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("down");
      })
    );
    expect((await connect("Alice")).closed).toEqual([[4002, "auth_unavailable"]]);
  });
});

describe("sala", () => {
  it("o nome vem da identidade verificada; host adiciona bot, escolhe o alvo e inicia; só o host", async () => {
    const h = makeHarness(DominoRoom);
    const alice = await h.connect("Alice");
    const bob = await h.connect("Bob");
    await h.say(alice, { type: "join", name: "Rei do Dominó" });
    await h.say(bob, { type: "join", name: "Bob" });
    expect(view(alice)!.players.map((p) => p.name)).toEqual(["Alice", "Bob"]);
    await h.say(bob, { type: "start" });
    expect(bob.sent.pop()).toEqual({ type: "error", error: "not_host" });
    await h.say(alice, { type: "add_bot", level: "hard" });
    await h.say(alice, { type: "add_bot", level: "easy" });
    await h.say(alice, { type: "set_target", target: 10 });
    await h.say(alice, { type: "swap_seats", a: "Bob", b: "bot:1" });
    expect(view(bob)!.players.map((p) => [p.id, p.side])).toEqual([
      ["Alice", 0],
      ["bot:1", 1],
      ["Bob", 0],
      ["bot:2", 1],
    ]); // Alice and Bob are now partners (across)
    expect(view(bob)!.target).toBe(10);
    await h.say(alice, { type: "start" });
    expect(view(bob)!.phase).toBe("playing");
    expect(view(bob)!.boneyard).toBe(0);
  });

  it("a quinta pessoa assiste; o host expulsa", async () => {
    const h = makeHarness(DominoRoom);
    const alice = await h.connect("Alice");
    await h.say(alice, { type: "join", name: "Alice" });
    for (let i = 0; i < 3; i++) await h.say(alice, { type: "add_bot", level: "easy" });
    const carol = await h.connect("Carol");
    await h.say(carol, { type: "join", name: "Carol" });
    expect(carol.sent.pop()).toEqual({ type: "error", error: "room_full" });
    await h.say(alice, { type: "remove_bot", botId: "bot:3" });
    await h.say(carol, { type: "join", name: "Carol" });
    expect(view(alice)!.players.map((p) => p.id)).toContain("Carol");
    await h.say(alice, { type: "kick", playerId: "Carol" });
    expect(carol.closed).toEqual([[4003, "kicked"]]);
    expect(view(alice)!.players.map((p) => p.id)).not.toContain("Carol");
  });
});

describe("cada jogador recebe só a própria visão", () => {
  it("a mão de cada um confere com o servidor; dos outros só a contagem; o dorme só como número", async () => {
    const h = await twoHumans();
    const srv = secret(h).state;
    const va = view(h.alice)!;
    const vb = view(h.bob)!;
    expect(va.hand).toEqual(srv.players[0].hand);
    expect(vb.hand).toEqual(srv.players[1].hand);
    expect(va.hand.some((t) => vb.hand.includes(t))).toBe(false);
    expect(va.players.map((p) => p.tiles)).toEqual([7, 7]);
    expect(va.boneyard).toBe(14);
    expect(va.revealed).toBeNull();
  });

  it("jogando de verdade: em NENHUMA mensagem da Alice aparece pedra da mão do Bob ou do dorme, até a revelação", async () => {
    const h = await twoHumans();
    let checked = 0;
    for (let i = 0; i < 40 && secret(h).state.phase === "playing"; i++) {
      await step(h);
      const s = secret(h).state;
      for (const [conn, viewerIdx] of [
        [h.alice, 0],
        [h.bob, 1],
      ] as const) {
        const v = view(conn)!;
        const raw = JSON.stringify(v);
        expect(raw).not.toContain('"boneyard":[');
        expect(v.players.every((p) => !("hand" in p))).toBe(true);
        if (s.phase !== "playing") continue;
        const other = s.players[1 - viewerIdx].hand;
        const visible = new Set([...v.hand, ...v.chain.map((p) => p.tile), ...v.events.flatMap((e) => (e.t === "play" ? [e.tile] : []))]);
        expect(other.some((t) => visible.has(t))).toBe(false);
        expect(s.boneyard.some((t) => visible.has(t))).toBe(false);
        expect(v.revealed).toBeNull();
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(4);
    // every message ever sent to Alice while playing: no "revealed" and no hand in the player list
    for (const msg of h.alice.sent.filter((m) => m.type === "state")) {
      const st = (msg as unknown as { state: DominoView }).state;
      if (st.phase === "playing") expect(st.revealed).toBeNull();
      expect(st.players.every((p) => !("hand" in p))).toBe(true);
    }
  });

  it("no fim da mão todo mundo vê todas as mãos", async () => {
    const h = await twoHumans();
    const ctl = secret(h);
    ctl.state = {
      ...ctl.state,
      chain: [{ tile: T(6, 3), left: 6, right: 3 }],
      start: 0,
      opening: null,
      turn: 0,
      players: ctl.state.players.map((p, i) => (i === 0 ? { ...p, hand: [T(3, 5)] } : { ...p, hand: [T(0, 0), T(1, 4)] })),
    };
    await h.say(h.alice, { type: "play", tile: T(3, 5) });
    expect(view(h.alice)!.phase).toBe("hand_over");
    expect(view(h.alice)!.revealed).toEqual({ Alice: [], Bob: [T(0, 0), T(1, 4)] });
    expect(view(h.bob)!.revealed).toEqual({ Alice: [], Bob: [T(0, 0), T(1, 4)] });
  });

  it("espectador (sem assento) recebe visão sem mão e continua recebendo as atualizações", async () => {
    const h = await twoHumans();
    const carol = await h.connect("Carol");
    await h.say(carol, { type: "join", name: "Carol" });
    expect(carol.sent.pop()).toEqual({ type: "error", error: "game_in_progress" });
    expect(view(carol)!.hand).toEqual([]);
    expect(view(carol)!.legal).toEqual([]);
    const before = view(carol)!.eventSeq;
    await step(h);
    expect(view(carol)!.eventSeq).toBeGreaterThan(before);
    expect(view(carol)!.hand).toEqual([]);
  });

  it("o estado completo (com mãos e dorme) vai pro storage, nunca pro cliente", async () => {
    const h = await twoHumans();
    await vi.waitFor(() => expect((h.store.get("state") as DominoState).boneyard.length).toBe(14));
    expect((h.store.get("state") as DominoState).players[0].hand).toHaveLength(7);
  });
});

describe("partida", () => {
  it("jogada fora da vez é recusada só pra quem errou; a válida chega pra todos", async () => {
    const h = await twoHumans();
    const s = secret(h).state;
    const [cur, other] = s.players[s.turn].id === "Alice" ? [h.alice, h.bob] : [h.bob, h.alice];
    await h.say(other, { type: "play", tile: view(other)!.hand[0] });
    expect(other.sent.pop()).toEqual({ type: "error", error: "not_your_turn" });
    await h.say(cur, { type: "play", tile: s.opening! });
    expect(view(h.alice)!.chain.map((p) => p.tile)).toEqual([s.opening]);
    expect(view(h.bob)!.eventSeq).toBe(view(h.alice)!.eventSeq);
  });

  it("contra bot: o bot joga sozinho; sem ninguém conectado o servidor pausa", async () => {
    vi.useFakeTimers();
    const h = makeHarness(DominoRoom);
    const alice = await h.connect("Alice");
    await h.say(alice, { type: "join", name: "Alice" });
    await h.say(alice, { type: "add_bot", level: "hard" });
    await h.say(alice, { type: "start" });
    const ctl = secret(h);
    // turn on the bot, so it does not depend on the shuffle
    const botSeat = ctl.state.players.findIndex((p) => p.bot);
    ctl.state = { ...ctl.state, turn: botSeat, opening: null };
    ctl.resume();
    const seq = ctl.state.eventSeq;
    vi.advanceTimersByTime(TIMING.BOT_THINK_MAX_MS + 100);
    expect(ctl.state.eventSeq).toBeGreaterThan(seq);
    h.drop(alice);
    const frozen = ctl.state.eventSeq;
    vi.advanceTimersByTime(60_000);
    expect(ctl.state.eventSeq).toBe(frozen);
  });

  it("DOMINO_SPEED acelera os bots (teste ponta a ponta)", async () => {
    vi.useFakeTimers();
    const h = makeHarness(DominoRoom, { env: { DOMINO_SPEED: "10" } });
    const alice = await h.connect("Alice");
    await h.say(alice, { type: "join", name: "Alice" });
    await h.say(alice, { type: "add_bot", level: "easy" });
    await h.say(alice, { type: "start" });
    const ctl = secret(h);
    ctl.state = { ...ctl.state, turn: 1, opening: null };
    ctl.resume();
    const seq = ctl.state.eventSeq;
    vi.advanceTimersByTime(TIMING.BOT_THINK_MAX_MS / 10 + 20);
    expect(ctl.state.eventSeq).toBeGreaterThan(seq);
  });
});

describe("fim de partida", () => {
  it("grava o histórico (prefixo DOMINO:) com os pontos de cada um", async () => {
    vi.useFakeTimers();
    const h = await twoHumans();
    const ctl = secret(h);
    ctl.state = {
      ...ctl.state,
      chain: [{ tile: T(6, 3), left: 6, right: 3 }],
      start: 0,
      opening: null,
      turn: 0,
      scores: [5, 2],
      target: 6,
      players: ctl.state.players.map((p, i) => (i === 0 ? { ...p, hand: [T(3, 3)] } : { ...p, hand: [T(0, 0), T(1, 4)] })),
    };
    await h.say(h.alice, { type: "play", tile: T(3, 3) }); // carroça: +2 → 7
    expect(view(h.alice)!.phase).toBe("hand_over");
    vi.advanceTimersByTime(TIMING.PLAY_SETTLE_MS + TIMING.HAND_END_MS + 50);
    expect(view(h.alice)!.phase).toBe("game_over");
    expect(view(h.bob)!.winnerSide).toBe(0);
    vi.useRealTimers();
    await vi.waitFor(() => expect(history).toHaveLength(1));
    expect(history[0]).toMatchObject({ room_id: "DOMINO:ABCD", winner_name: "Alice" });
    expect(history[0].players_summary).toEqual([
      { name: "Alice", score: 7 },
      { name: "Bob", score: 2 },
    ]);
  });

  it("com 4 jogadores o histórico diz a dupla vencedora e cada um leva os pontos da dupla", async () => {
    vi.useFakeTimers();
    const h = makeHarness(DominoRoom);
    const alice = await h.connect("Alice");
    await h.say(alice, { type: "join", name: "Alice" });
    for (let i = 0; i < 3; i++) await h.say(alice, { type: "add_bot", level: "easy" });
    await h.say(alice, { type: "start" });
    const ctl = secret(h);
    ctl.state = {
      ...ctl.state,
      chain: [{ tile: T(6, 3), left: 6, right: 3 }],
      start: 0,
      opening: null,
      turn: 0,
      scores: [3, 1],
      target: 3,
      players: ctl.state.players.map((p, i) => ({ ...p, hand: i === 0 ? [T(3, 5)] : [[T(0, 0)], [T(1, 1)], [T(2, 2)]][i - 1] })),
    };
    await h.say(alice, { type: "play", tile: T(3, 5) });
    vi.advanceTimersByTime(TIMING.PLAY_SETTLE_MS + TIMING.HAND_END_MS + 50);
    vi.useRealTimers();
    await vi.waitFor(() => expect(history).toHaveLength(1));
    expect(history[0].winner_name).toBe("Dupla Alice e Robô Bia");
    expect(history[0].players_summary).toEqual([
      { name: "Alice", score: 4 },
      { name: "Robô Bia", score: 4 },
      { name: "Robô Zeca", score: 1 },
      { name: "Robô Tião", score: 1 },
    ]);
  });
});
