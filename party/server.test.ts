import { afterEach, describe, expect, it, vi } from "vitest";
import FodinhaRoom from "./server";
import { FakeConn, makeHarness, stubSupabase } from "./test-utils";
import type { FodinhaLobby } from "../src/lib/game/lobby";
import type { GameState } from "../src/lib/game/state-machine";
import { createTestState } from "../src/lib/game/testHelpers";
import { isHiddenCard } from "../src/lib/game/view";
import { mulberry32 } from "../src/lib/random";

// Integration tests of the Fodinha room server (party/server.ts): real messages
// coming in through fake connections, with the fake Supabase
// (party/test-utils.ts). The "hand-built" states enter through the same production
// path (the room's own storage, read in onStart) so we can
// control which cards each player has without depending on shuffling.

type Sent = { type?: string; state?: GameState; winnerId?: string; cards?: unknown[]; emoji?: string };
const allState = (c: FakeConn) => (c.sent as Sent[]).filter((m) => m.type === "state").map((m) => m.state!);
const lastState = (c: FakeConn) => allState(c).at(-1);
const tricks = (c: FakeConn) => (c.sent as Sent[]).filter((m) => m.type === "trick_result");

const VIRA = { suit: "diamonds", value: "J" } as const; // manilha = Q (none in the tests' hands)

async function setup(roomState?: GameState) {
  vi.useFakeTimers();
  const history: { room_id: string; winner_name: string; players_summary: { name: string; score: number }[] }[] = [];
  stubSupabase(history);
  const h = makeHarness(FodinhaRoom, { storage: roomState ? { state: roomState } : undefined });
  await h.server.onStart!();
  /** The state saved in the room's own storage. */
  const saved = () => h.store.get("state") as GameState | undefined;
  return { ...h, history, saved };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("autenticação", () => {
  it("recusa conexão sem token, com token inválido e com nome que não é o dono do token", async () => {
    const { connect } = await setup();
    expect((await connect("Alice", "")).closed).toEqual([[4001, "missing auth"]]);
    expect((await connect("Alice", "token-que-nao-existe")).closed).toEqual([[4001, "unauthorized"]]);
    expect((await connect("Mallory", "user:Alice")).closed).toEqual([[4001, "identity mismatch"]]);
  });

  it("Supabase fora do ar: fecha com 4002 (a tela avisa e continua tentando), sem derrubar o servidor", async () => {
    const { connect } = await setup();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect((await connect("Alice")).closed).toEqual([[4002, "auth_unavailable"]]);
  });

  it("aceita o dono do token", async () => {
    const { connect } = await setup();
    expect((await connect("Alice")).closed).toEqual([]);
  });
});

describe("estado salvo da sala", () => {
  it("quem conecta recebe a partida que já estava rolando (sobrevive a reinício do servidor)", async () => {
    const saved = createTestState({
      vira: VIRA,
      hands: [{ id: "Alice", cards: [{ suit: "hearts", value: "5" }] }, { id: "Bob", cards: [{ suit: "clubs", value: "5" }] }],
    });
    const { connect } = await setup(saved);
    const alice = await connect("Alice");
    expect(lastState(alice)).toMatchObject({ phase: "playing", currentRoundCards: 1 });
    expect(lastState(alice)!.players.map((p) => p.id)).toEqual(["Alice", "Bob"]);
  });

  // The timers live in memory: a restart (every deploy is one) loses them, so the room has to start them again.
  it("reinício no placar entre rodadas: a próxima rodada começa sozinha, uma vez só", async () => {
    const before = await setup(
      createTestState({
        vira: VIRA,
        currentPlayerIndex: 1,
        hands: [{ id: "Alice", cards: [{ suit: "hearts", value: "5" }] }, { id: "Bob", cards: [{ suit: "clubs", value: "5" }] }],
      })
    );
    const oldAlice = await before.connect("Alice");
    const oldBob = await before.connect("Bob");
    await before.say(oldBob, { type: "play_card", playerId: "Bob", cardIndex: 0 });
    await before.say(oldAlice, { type: "play_card", playerId: "Alice", cardIndex: 0 });
    expect(before.saved()!.phase).toBe("round_end");
    const store = Object.fromEntries(before.store);
    vi.clearAllTimers(); // the old server is gone, with its timer

    const again = makeHarness(FodinhaRoom, { storage: store });
    await again.server.onStart!();
    const alice = await again.connect("Alice");
    expect(lastState(alice)!.phase).toBe("round_end");
    await vi.advanceTimersByTimeAsync(5_900);
    expect(lastState(alice)!.phase).toBe("round_end"); // the scoreboard gets its usual time
    await vi.advanceTimersByTimeAsync(200);
    expect(lastState(alice)).toMatchObject({ phase: "shuffling", currentRoundCards: 2, dealerIndex: 1 });
    expect(lastState(alice)!.players.map((p) => p.score)).toEqual([0, 1]);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(lastState(alice)).toMatchObject({ phase: "shuffling", currentRoundCards: 2 });
  });

  it("reinício na vez de um robô (Modo Teste): ele joga e a partida segue", async () => {
    const { connect } = await setup(
      createTestState({
        vira: VIRA,
        currentPlayerIndex: 1,
        hands: [
          { id: "Alice", cards: [{ suit: "hearts", value: "5" }, { suit: "hearts", value: "6" }] },
          { id: "bot:1", cards: [{ suit: "clubs", value: "5" }, { suit: "clubs", value: "6" }] },
        ],
      })
    );
    const alice = await connect("Alice");
    expect(lastState(alice)!.tableCards).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_300);
    expect(lastState(alice)!.tableCards).toMatchObject([{ playerId: "bot:1" }]);
    expect(lastState(alice)!.currentPlayerIndex).toBe(0); // Alice's turn
  });

  it("reinício na vez de uma pessoa: ninguém joga por ela", async () => {
    const { connect } = await setup(
      createTestState({
        vira: VIRA,
        hands: [{ id: "Alice", cards: [{ suit: "hearts", value: "5" }] }, { id: "bot:1", cards: [{ suit: "clubs", value: "5" }] }],
      })
    );
    const alice = await connect("Alice");
    await vi.advanceTimersByTimeAsync(30_000);
    expect(lastState(alice)).toMatchObject({ phase: "playing", currentPlayerIndex: 0, tableCards: [] });
  });

  it("sala nova (sem partida salva): só a sala de espera, nenhuma partida até alguém iniciar", async () => {
    const { connect } = await setup();
    expect((await connect("Alice")).sent).toEqual([{ type: "lobby", lobby: { hostId: null, players: [] } }]);
  });

  it("não usa mais a tabela rooms do Supabase (nem pra ler, nem pra gravar)", async () => {
    const { connect, say } = await setup();
    const alice = await connect("Alice");
    await say(alice, { type: "start_game", players: [{ id: "Alice", name: "Alice" }, { id: "Bob", name: "Bob" }] });
    const urls = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes("/rest/v1/rooms"))).toBe(false);
  });
});

describe("sigilo das mãos (cada conexão recebe a SUA visão)", () => {
  const hands = (round: 1 | 2) =>
    createTestState({
      vira: VIRA,
      hands:
        round === 1
          ? [{ id: "Alice", cards: [{ suit: "hearts", value: "5" }] }, { id: "Bob", cards: [{ suit: "clubs", value: "6" }] }]
          : [
              { id: "Alice", cards: [{ suit: "hearts", value: "5" }, { suit: "spades", value: "A" }] },
              { id: "Bob", cards: [{ suit: "clubs", value: "6" }, { suit: "hearts", value: "K" }] },
            ],
    });
  const cardsSeenBy = (c: FakeConn, id: string) => lastState(c)!.players.find((p) => p.id === id)!.cards;

  it("rodada normal: a Alice vê as cartas dela e só a QUANTIDADE das do Bob (e vice-versa)", async () => {
    const { connect } = await setup(hands(2));
    const alice = await connect("Alice");
    const bob = await connect("Bob");
    expect(cardsSeenBy(alice, "Alice")).toEqual([{ suit: "hearts", value: "5" }, { suit: "spades", value: "A" }]);
    expect(cardsSeenBy(alice, "Bob")).toHaveLength(2);
    expect(cardsSeenBy(alice, "Bob").every(isHiddenCard)).toBe(true);
    expect(JSON.stringify(alice.sent)).not.toContain('"K"');
    expect(cardsSeenBy(bob, "Alice").every(isHiddenCard)).toBe(true);
    expect(JSON.stringify(bob.sent)).not.toContain('"A"');
  });

  it("rodada de 1 carta (às cegas): cada um vê a carta do outro e NÃO a própria", async () => {
    const { connect } = await setup(hands(1));
    const alice = await connect("Alice");
    expect(cardsSeenBy(alice, "Alice").every(isHiddenCard)).toBe(true);
    expect(cardsSeenBy(alice, "Bob")).toEqual([{ suit: "clubs", value: "6" }]);
    expect(JSON.stringify(alice.sent)).not.toContain('"hearts"');
  });

  it("depois de uma jogada, cada um continua recebendo só a própria visão", async () => {
    const { connect, say } = await setup(hands(2));
    const alice = await connect("Alice");
    const bob = await connect("Bob");
    await say(alice, { type: "play_card", playerId: "Alice", cardIndex: 0 });
    // the played card is public (on the table); the rest of each hand stays private
    expect(lastState(bob)!.tableCards).toEqual([{ playerId: "Alice", card: { suit: "hearts", value: "5" } }]);
    expect(cardsSeenBy(bob, "Alice").every(isHiddenCard)).toBe(true);
    expect(JSON.stringify(bob.sent)).not.toContain('"spades"');
  });
});

describe("pergunta HTTP 'a sala tem partida?'", () => {
  const ask = (h: { server: FodinhaRoom }, method = "GET") => h.server.onRequest(new Request("http://x/parties/main/ABCD", { method }));

  it("sala sem partida: exists false; com partida: exists true e a fase (sem cartas)", async () => {
    const empty = await setup();
    expect(await (await ask(empty)).json()).toEqual({ exists: false, phase: null });
    const busy = await setup(createTestState({ vira: VIRA, hands: [{ id: "Alice", cards: [{ suit: "hearts", value: "5" }] }, { id: "Bob", cards: [] }] }));
    const res = await ask(busy);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const body = await res.text();
    expect(JSON.parse(body)).toEqual({ exists: true, phase: "playing" });
    expect(body).not.toContain("hearts");
  });

  it("só GET (e o preflight)", async () => {
    const h = await setup();
    expect((await ask(h, "OPTIONS")).status).toBe(204);
    expect((await ask(h, "POST")).status).toBe(405);
  });
});

describe("início de partida", () => {
  const two = [
    { id: "Alice", name: "Alice" },
    { id: "Bob", name: "Bob" },
  ];

  it("start_game cria a partida pra todos, persiste a sala e é idempotente", async () => {
    const { connect, say, saved } = await setup();
    const alice = await connect("Alice");
    const bob = await connect("Bob");
    await say(alice, { type: "start_game", players: two });
    expect(lastState(bob)).toMatchObject({ phase: "shuffling", currentRoundCards: 1 });
    expect(lastState(bob)!.players.map((p) => p.id)).toEqual(["Alice", "Bob"]);
    expect(saved()).toMatchObject({ phase: "shuffling" });

    // Each client sends start_game on connect: the second one must not step on a game in progress.
    const before = allState(bob).length;
    await say(bob, { type: "start_game", players: [{ id: "Bob", name: "Bob" }] });
    expect(allState(bob)).toHaveLength(before);
  });

  it("depois do fim da partida, start_game recomeça do zero", async () => {
    const over = { ...createTestState({ vira: VIRA, hands: [{ id: "Alice", cards: [], score: 7 }, { id: "Bob", cards: [], score: 2 }] }), phase: "game_over" as const };
    const { connect, say } = await setup(over);
    const alice = await connect("Alice");
    await say(alice, { type: "start_game", players: two });
    expect(lastState(alice)).toMatchObject({ phase: "shuffling" });
    expect(lastState(alice)!.players.every((p) => p.score === 0)).toBe(true);
  });

  it("ignora ação em nome de outro jogador (o playerId precisa ser o da identidade verificada)", async () => {
    const saved = createTestState({
      phase: "betting",
      vira: VIRA,
      currentPlayerIndex: 0,
      hands: [{ id: "Alice", cards: [{ suit: "hearts", value: "5" }] }, { id: "Bob", cards: [{ suit: "clubs", value: "5" }] }],
    });
    const { connect, say } = await setup(saved);
    const bob = await connect("Bob");
    const before = allState(bob).length;
    await say(bob, { type: "bet", playerId: "Alice", bet: 1 }); // Bob trying to bet as Alice
    expect(allState(bob)).toHaveLength(before);
  });

  it("mensagem quebrada ou de conexão sem identidade não derruba nada", async () => {
    const { connect, say, server } = await setup();
    const alice = await connect("Alice");
    await server.onMessage!("isso não é json", alice as never);
    await server.onMessage!(new ArrayBuffer(4), alice as never);
    const mallory = await connect("Mallory", "user:Alice");
    await say(mallory, { type: "start_game", players: two });
    expect(allState(alice)).toEqual([]);
  });
});

describe("apostas", () => {
  const betting = () =>
    createTestState({
      phase: "betting",
      vira: VIRA,
      currentPlayerIndex: 1, // Bob bets first (the dealer is Alice)
      hands: [
        { id: "Alice", cards: [{ suit: "hearts", value: "5" }, { suit: "spades", value: "4" }] },
        { id: "Bob", cards: [{ suit: "clubs", value: "5" }, { suit: "diamonds", value: "4" }] },
      ],
    });

  it("segue a ordem, recusa aposta fora da vez e a aposta que 'fecha' a conta; depois libera as jogadas", async () => {
    const { connect, say } = await setup(betting());
    const alice = await connect("Alice");
    const bob = await connect("Bob");

    await say(alice, { type: "bet", playerId: "Alice", bet: 0 }); // out of turn
    expect(lastState(alice)!.players[0].bet).toBeNull();

    await say(bob, { type: "bet", playerId: "Bob", bet: 1 });
    expect(lastState(alice)!.players[1].bet).toBe(1);

    await say(alice, { type: "bet", playerId: "Alice", bet: 1 }); // 1 + 1 = 2 cards: it would close the count
    expect(lastState(alice)!.players[0].bet).toBeNull();

    await say(alice, { type: "bet", playerId: "Alice", bet: 0 });
    expect(lastState(bob)).toMatchObject({ phase: "playing", currentPlayerIndex: 1 });
  });
});

describe("vazas e fim de rodada (com 'segurar a vaza' antes de avançar)", () => {
  // 3 cards each: so there are 2 tricks "in the middle" of the round (the last trick is never held).
  const playing = () =>
    createTestState({
      vira: VIRA,
      currentPlayerIndex: 1, // Bob leads
      hands: [
        { id: "Alice", cards: [{ suit: "hearts", value: "5" }, { suit: "spades", value: "4" }, { suit: "hearts", value: "4" }] },
        { id: "Bob", cards: [{ suit: "clubs", value: "5" }, { suit: "diamonds", value: "4" }, { suit: "clubs", value: "4" }] },
      ],
    });

  it("a vaza fechada fica visível 1,2s (2s se quem jogou por último ganhou) antes de o estado avançar", async () => {
    const { connect, say } = await setup(playing());
    const alice = await connect("Alice");
    const bob = await connect("Bob");

    // Bob (clubs 5) leads and Alice (hearts 5) plays last: Bob wins, it wasn't the last trick → 1200ms
    await say(bob, { type: "play_card", playerId: "Bob", cardIndex: 0 });
    await say(alice, { type: "play_card", playerId: "Alice", cardIndex: 0 });
    expect(tricks(alice)).toHaveLength(1);
    expect(tricks(alice)[0]).toMatchObject({ winnerId: "Bob" });
    const afterPlay = allState(alice).length;
    await vi.advanceTimersByTimeAsync(1199);
    expect(allState(alice)).toHaveLength(afterPlay); // no new state during the reveal
    await vi.advanceTimersByTimeAsync(2);
    const s = lastState(alice)!;
    expect(s.tableCards).toEqual([]);
    expect(s.players[1].tricks).toBe(1);
    expect(s.currentPlayerIndex).toBe(1); // the winner leads the next trick

    // Bob leads again (diamonds 4) and Alice answers with spades 4: spades > diamonds, Alice wins
    // playing LAST → the reveal is longer (2000ms).
    await say(bob, { type: "play_card", playerId: "Bob", cardIndex: 0 });
    await say(alice, { type: "play_card", playerId: "Alice", cardIndex: 0 });
    expect(tricks(alice)).toHaveLength(2);
    expect(tricks(alice)[1]).toMatchObject({ winnerId: "Alice" });
    const held = allState(alice).length;
    await vi.advanceTimersByTimeAsync(1999);
    expect(allState(alice)).toHaveLength(held);
    await vi.advanceTimersByTimeAsync(2);
    expect(lastState(alice)).toMatchObject({ currentPlayerIndex: 0 }); // Alice leads the 3rd trick
    expect(lastState(alice)!.players[0].tricks).toBe(1);
  });

  it("jogada inválida (fora da vez ou carta que não existe) não muda a partida — e o servidor reenvia o estado certo", async () => {
    const { connect, say } = await setup(playing());
    const alice = await connect("Alice");
    const bob = await connect("Bob");
    const real = lastState(alice)!;

    // Resending the authoritative state is what makes the client that PREDICTED the play
    // (optimistic prediction) go back to the true state.
    await say(alice, { type: "play_card", playerId: "Alice", cardIndex: 0 }); // it's Bob's turn
    expect(lastState(alice)).toEqual(real);
    await say(bob, { type: "play_card", playerId: "Bob", cardIndex: 9 }); // card that doesn't exist
    expect(lastState(alice)).toEqual(real);
    expect(tricks(alice)).toHaveLength(0);
    expect(lastState(alice)!.tableCards).toEqual([]);
  });

  it("última vaza: placar aparece na hora, e a próxima rodada começa sozinha depois de ~6s", async () => {
    const last = createTestState({
      vira: VIRA,
      currentPlayerIndex: 1,
      hands: [{ id: "Alice", cards: [{ suit: "hearts", value: "5" }] }, { id: "Bob", cards: [{ suit: "clubs", value: "5" }] }],
    });
    const { connect, say, saved } = await setup(last);
    const alice = await connect("Alice");
    const bob = await connect("Bob");
    await say(bob, { type: "play_card", playerId: "Bob", cardIndex: 0 });
    await say(alice, { type: "play_card", playerId: "Alice", cardIndex: 0 });

    // Bob won the trick but had bet 0 → takes 1 damage; Alice got it right.
    expect(lastState(alice)).toMatchObject({ phase: "round_end" });
    expect(lastState(alice)!.players.map((p) => p.score)).toEqual([0, 1]);

    await vi.advanceTimersByTimeAsync(5900);
    expect(lastState(alice)!.phase).toBe("round_end");
    await vi.advanceTimersByTimeAsync(200);
    const next = lastState(alice)!;
    expect(next).toMatchObject({ phase: "shuffling", currentRoundCards: 2, dealerIndex: 1 });
    expect(saved()!.phase).toBe("shuffling"); // and it was saved in the room's storage
  });
});

describe("votação pra encerrar", () => {
  it("quem só assiste não conta no quórum", async () => {
    const two = createTestState({ vira: VIRA, hands: ["Alice", "Bob"].map((id) => ({ id, cards: [{ suit: "hearts", value: "5" }] })) });
    const { connect, say } = await setup(two);
    const alice = await connect("Alice");
    for (const n of ["Bob", "Carol", "Dave"]) await connect(n);
    await say(alice, { type: "vote_end", playerId: "Alice" });
    expect(lastState(alice)!.phase).toBe("game_over"); // 1 of the 2 players, even with 4 people in the room
  });

  it("encerrar enquanto uma vaza está sendo mostrada vale: a vaza não traz a partida de volta", async () => {
    const mid = createTestState({
      vira: VIRA,
      currentPlayerIndex: 0,
      hands: [
        { id: "Alice", cards: [{ suit: "hearts", value: "5" }, { suit: "spades", value: "4" }] },
        { id: "Bob", cards: [{ suit: "clubs", value: "6" }, { suit: "diamonds", value: "4" }] },
      ],
    });
    const { connect, say } = await setup(mid);
    const [alice, bob] = [await connect("Alice"), await connect("Bob")];
    await say(alice, { type: "play_card", playerId: "Alice", cardIndex: 0 });
    await say(bob, { type: "play_card", playerId: "Bob", cardIndex: 0 });
    expect(tricks(alice)).toHaveLength(1);
    await say(alice, { type: "vote_end", playerId: "Alice" });
    expect(lastState(alice)!.phase).toBe("game_over");
    await vi.advanceTimersByTimeAsync(5000);
    expect(lastState(alice)!.phase).toBe("game_over");
  });

  it("encerra quando metade dos CONECTADOS votou (aqui 2 de 4) e grava o histórico com o menor placar como vencedor", async () => {
    const four = createTestState({
      vira: VIRA,
      hands: ["Alice", "Bob", "Carol", "Dave"].map((id, i) => ({ id, cards: [{ suit: "hearts", value: "5" }], score: [5, 1, 3, 9][i] })),
    });
    const { connect, say, history } = await setup(four);
    const [alice, bob] = [await connect("Alice"), await connect("Bob"), await connect("Carol"), await connect("Dave")];

    await say(alice, { type: "vote_end", playerId: "Alice" });
    expect(lastState(alice)!.phase).toBe("playing");
    expect(lastState(alice)!.endVote).toEqual({ votes: ["Alice"] });
    await say(bob, { type: "vote_end", playerId: "Bob" });
    expect(lastState(alice)!.phase).toBe("game_over");

    await vi.waitFor(() => expect(history).toHaveLength(1));
    expect(history[0].room_id).toBe("ABCD");
    expect(history[0].winner_name).toBe("Bob");
    expect(history[0].players_summary.map((p) => p.score)).toEqual([1, 3, 5, 9]);
  });
});

describe("sala de espera", () => {
  const seats = (c: FakeConn) => c.last<{ lobby: FodinhaLobby }>("lobby")!.lobby;
  const ids = (c: FakeConn) => seats(c).players.map((p) => p.id);
  const enter = async (h: Awaited<ReturnType<typeof setup>>, ...names: string[]) => {
    const conns: FakeConn[] = [];
    for (const n of names) {
      const c = await h.connect(n);
      await h.say(c, { type: "join", name: "outro nome", avatarUrl: null });
      conns.push(c);
    }
    return conns;
  };

  it("quem entra senta na ordem de chegada, com o nome verificado, e o primeiro é o host", async () => {
    const h = await setup();
    const [alice] = await enter(h, "Alice", "Bob");
    expect(seats(alice)).toEqual({
      hostId: "Alice",
      players: ["Alice", "Bob"].map((id) => ({ id, name: id, avatarUrl: null, connected: true })),
    });
  });

  it("só o host começa, com quem está conectado e na ordem dos assentos", async () => {
    const h = await setup();
    const [alice, bob, carol] = await enter(h, "Alice", "Bob", "Carol");
    await h.say(bob, { type: "reorder", order: ["Carol", "Ninguém", "Alice", "Carol"] });
    expect(ids(alice)).toEqual(["Carol", "Alice", "Bob"]);
    expect(seats(alice).hostId).toBe("Alice"); // the seat order doesn't change who the host is
    await h.say(bob, { type: "start" });
    expect(allState(alice)).toEqual([]);
    h.drop(bob);
    await h.say(alice, { type: "start" });
    expect(lastState(carol)!.players.map((p) => p.id)).toEqual(["Carol", "Alice"]);
  });

  it("sozinho ninguém começa", async () => {
    const h = await setup();
    const [alice] = await enter(h, "Alice");
    await h.say(alice, { type: "start" });
    expect(allState(alice)).toEqual([]);
  });

  it("quem cai tem 15s pra voltar; depois perde o assento e a coroa passa adiante", async () => {
    const h = await setup();
    const [alice, bob] = await enter(h, "Alice", "Bob");
    h.drop(alice);
    expect(seats(bob).players[0]).toMatchObject({ id: "Alice", connected: false });
    await vi.advanceTimersByTimeAsync(14_000);
    const [again] = await enter(h, "Alice");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(seats(bob).hostId).toBe("Alice");
    h.drop(again);
    await vi.advanceTimersByTimeAsync(15_001);
    expect(seats(bob)).toMatchObject({ hostId: "Bob", players: [{ id: "Bob" }] });
  });

  it("no meio da partida o assento de quem joga não some; quem chegou depois joga a próxima", async () => {
    const h = await setup();
    const [alice, bob] = await enter(h, "Alice", "Bob");
    await h.say(alice, { type: "start" });
    const [carol] = await enter(h, "Carol");
    expect(lastState(carol)!.players.map((p) => p.id)).toEqual(["Alice", "Bob"]);
    h.drop(bob);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(seats(alice).players.find((p) => p.id === "Bob")).toMatchObject({ connected: false });
    await h.say(alice, { type: "vote_end", playerId: "Alice" });
    expect(lastState(alice)!.phase).toBe("game_over");
    await h.say(carol, { type: "start" }); // after a match anyone at the table starts the next one
    expect(lastState(alice)!.players.map((p) => p.id)).toEqual(["Alice", "Carol"]);
  });

  it("sobrevive a um reinício do servidor: os assentos esperam as pessoas voltarem", async () => {
    const h = await setup();
    await enter(h, "Alice", "Bob");
    const again = makeHarness(FodinhaRoom, { storage: Object.fromEntries(h.store) });
    await again.server.onStart!();
    const alice = await again.connect("Alice");
    expect(seats(alice)).toMatchObject({ hostId: "Alice", players: [{ id: "Alice", connected: false }, { id: "Bob", connected: false }] });
    await again.say(alice, { type: "join", name: "Alice" });
    await vi.advanceTimersByTimeAsync(15_001);
    expect(ids(alice)).toEqual(["Alice"]);
  });
});

describe("mensagens efêmeras", () => {
  it("emoji e aviso de embaralhar vão pros outros, sem mexer na partida nem exigir a vez", async () => {
    const { connect, say } = await setup();
    const alice = await connect("Alice");
    const bob = await connect("Bob");
    await say(alice, { type: "emoji", emoji: "🎉", fromPlayerId: "Alice" });
    await say(alice, { type: "shuffle_announce", dealerName: "Alice", label: "✂️ Cortar" });
    const ephemeral = (c: FakeConn) => (c.sent as Sent[]).map((m) => m.type).filter((t) => t !== "lobby");
    expect(ephemeral(bob)).toEqual(["emoji", "shuffle_announce"]);
    expect(ephemeral(alice)).toEqual([]); // the sender doesn't get it back
  });
});

describe("bots (Modo Teste)", () => {
  it("esperam a vez deles e a partida segue quando o humano age", async () => {
    vi.spyOn(Math, "random").mockImplementation(mulberry32(3));
    const { connect, say } = await setup();
    const alice = await connect("Alice");
    await say(alice, { type: "start_game", players: [{ id: "Alice", name: "Alice" }, { id: "bot:1", name: "Robô 1" }] });
    // Alice (host) is who shuffles in the first round: nothing happens without her.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(lastState(alice)!.phase).toBe("shuffling");

    await say(alice, { type: "shuffle", playerId: "Alice", style: "random" });
    expect(lastState(alice)!.phase).toBe("betting");
    // The bot is the first to bet: it bets by itself, after the humanized delay.
    await vi.advanceTimersByTimeAsync(1300);
    const s = lastState(alice)!;
    expect(s.players[1].bet).not.toBeNull();
    expect(s.players[s.currentPlayerIndex].id).toBe("Alice"); // now it waits for Alice
    await vi.advanceTimersByTimeAsync(10_000);
    expect(lastState(alice)!.players[0].bet).toBeNull();
  });

  it("uma partida inteira só de bots termina sozinha, com estados sempre válidos e o histórico gravado", async () => {
    vi.spyOn(Math, "random").mockImplementation(mulberry32(11));
    const { connect, say, history, saved } = await setup();
    const watcher = await connect("Alice");
    const bots = [1, 2, 3, 4].map((n) => ({ id: `bot:${n}`, name: `Robô ${n}` }));
    await say(watcher, { type: "start_game", players: bots });

    let steps = 0;
    while (lastState(watcher)!.phase !== "game_over" && steps++ < 4000) await vi.advanceTimersByTimeAsync(500);
    const end = lastState(watcher)!;
    expect(end.phase).toBe("game_over");

    // 4 players: the 40-card deck supports up to 9 cards per player
    expect(Math.max(...allState(watcher).map((s) => s.currentRoundCards))).toBe(9);

    // every snapshot of the game is valid: unique cards across hands, table and vira (the hidden ones excluded)
    for (const s of allState(watcher)) {
      const cards = [...s.players.flatMap((p) => p.cards), ...s.tableCards.map((t) => t.card), ...(s.vira ? [s.vira] : [])];
      const keys = cards.filter((c) => !isHiddenCard(c)).map((c) => `${c.suit}-${c.value}`);
      expect(new Set(keys).size).toBe(keys.length);
    }
    // Alice only watches: she never sees a hand, except in the blind one-card round (where everyone sees the others)
    for (const s of allState(watcher)) {
      const hands = s.players.flatMap((p) => p.cards);
      if (s.currentRoundCards === 1) expect(hands.every((c) => !isHiddenCard(c))).toBe(true);
      else expect(hands.every(isHiddenCard)).toBe(true);
    }
    // the score only goes up
    let prev = [0, 0, 0, 0];
    for (const s of allState(watcher)) {
      const scores = s.players.map((p) => p.score);
      scores.forEach((v, i) => expect(v).toBeGreaterThanOrEqual(prev[i]));
      prev = scores;
    }

    await vi.waitFor(() => expect(history).toHaveLength(1));
    const ranking = history[0].players_summary.map((p) => p.score);
    expect([...ranking].sort((a, b) => a - b)).toEqual(ranking); // from lowest (winner) to highest
    expect(history[0].winner_name).toBe(history[0].players_summary[0].name);
    expect(saved()!.phase).toBe("game_over");
  });
});
