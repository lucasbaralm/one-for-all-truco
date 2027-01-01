import { describe, expect, it } from "vitest";
import type { BotLevel } from "@/lib/roomkit/seats";
import { addBotSeat } from "@/lib/roomkit/seats";
import { manualClock, mulberry32 } from "@/lib/testing/clock";
import { VinteumController } from "./controller";
import { MAX_PLAYERS, MIN_BET, START_CHIPS, TIMING, type VinteumPlayer, type VinteumState, botBet, botMove, canDouble, createLobby, double, hit, newPlayer, placeBet, stand, startGame, total, waitingFor } from "./engine";
import { cards, dealt } from "./testkit";

function room(seed = 1, speed = 1) {
  const clock = manualClock();
  const seen: VinteumState[] = [];
  const c = new VinteumController(createLobby(), { rng: mulberry32(seed), now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, speed, onChange: (s) => void seen.push(s) });
  const P = (id: string) => c.state.players.find((p) => p.id === id)!;
  return { clock, c, seen, P };
}
type Room = ReturnType<typeof room>;
/** Two people at the table, first bets open. */
function pair(seed = 1): Room {
  const r = room(seed);
  for (const id of ["ana", "bia"]) r.c.dispatch(id, { type: "join", name: id });
  r.c.dispatch("ana", { type: "start" });
  return r;
}

describe("a sala", () => {
  it("só o host muda as rodadas e começa, e precisa de duas pessoas", () => {
    const { c } = room();
    c.dispatch("ana", { type: "join", name: "ana" });
    expect(c.dispatch("ana", { type: "start" })).toMatchObject({ error: "not_enough_players" });
    c.dispatch("bia", { type: "join", name: "bia" });
    expect(c.dispatch("bia", { type: "set_rounds", rounds: 5 })).toMatchObject({ error: "not_host" });
    expect(c.dispatch("bia", { type: "start" })).toMatchObject({ error: "not_host" });
    expect(c.dispatch("ana", { type: "set_rounds", rounds: 5 }).ok).toBe(true);
    expect(c.dispatch("ana", { type: "nada" } as never)).toMatchObject({ error: "unknown_message" });
    expect(c.dispatch("ana", { type: "start" }).ok).toBe(true);
    expect([c.state.phase, c.state.rounds]).toEqual(["betting", 5]);
  });
});

describe("o tempo", () => {
  it("quem não aposta entra com o mínimo, e quem não joga para com o que tem", () => {
    const { c, clock, P } = pair(5);
    c.dispatch("ana", { type: "bet", amount: 25 });
    clock.advance(TIMING.BET_MS - 1);
    expect(c.state.phase).toBe("betting");
    clock.advance(1);
    expect([c.state.phase, P("ana").bet, P("bia").bet]).toEqual(["playing", 25, MIN_BET]);
    clock.advance(TIMING.PLAY_MS);
    expect([c.state.phase, P("ana").cards.length, P("bia").cards.length]).toEqual(["result", 2, 2]);
  });
  it("com os dois parados o relógio passa por todos de uma vez", () => {
    const { c, clock } = pair(5);
    clock.advance(TIMING.BET_MS);
    expect(c.state.players.map((p) => p.bet)).toEqual([MIN_BET, MIN_BET]);
  });
  it("o resultado fica o tempo combinado e a próxima rodada abre sozinha", () => {
    const { c, clock } = pair(5);
    clock.advance(TIMING.BET_MS + TIMING.PLAY_MS);
    const left = c.state.deadline - clock.now();
    expect(left).toBe((c.state.house.length - 1) * TIMING.HOUSE_CARD_MS + TIMING.RESULT_MS);
    clock.advance(left - 1);
    expect(c.state.phase).toBe("result");
    clock.advance(1);
    expect([c.state.phase, c.state.round]).toEqual(["betting", 2]);
  });
  it("quem caiu não segura a mesa; se voltar a tempo, joga normalmente", () => {
    const { c, clock, P } = pair(5);
    c.dispatch("ana", { type: "bet", amount: 10 });
    c.setConnected("bia", false);
    clock.advance(TIMING.DISCONNECTED_MS - 100);
    c.setConnected("bia", true);
    clock.advance(1000);
    expect([c.state.phase, P("bia").bet]).toEqual(["betting", 0]);
    c.setConnected("bia", false);
    clock.advance(TIMING.DISCONNECTED_MS);
    expect([c.state.phase, P("bia").bet]).toEqual(["playing", MIN_BET]);
  });
  it("sala vazia para tudo, e quem volta ganha o tempo inteiro de novo", () => {
    const { c, clock } = pair(5);
    clock.advance(TIMING.BET_MS - 1000);
    c.setPaused(true);
    clock.advance(10 * 60_000);
    expect(c.state.phase).toBe("betting");
    c.setPaused(false);
    expect(c.state.deadline - clock.now()).toBe(TIMING.BET_MS);
  });
  it("não avisa mudança quando nada mudou", () => {
    const { c, seen } = pair();
    const n = seen.length;
    c.setConnected("ana", true);
    c.dispatch("ana", { type: "bet", amount: 1 });
    c.dispatch("ana", { type: "emoji", emoji: "👏" });
    expect(seen).toHaveLength(n);
  });
});

describe("os bots na mesa", () => {
  const withBots = (seed: number, levels: BotLevel[]) => {
    const r = room(seed);
    r.c.dispatch("ana", { type: "join", name: "ana" });
    for (const level of levels) r.c.dispatch("ana", { type: "add_bot", level });
    r.c.dispatch("ana", { type: "start" });
    return r;
  };
  it("cada um no seu ritmo: o que a pessoa faz não atrasa nem adianta ninguém", () => {
    const plays = (poke: boolean) => {
      const { c, clock } = withBots(9, ["medium", "medium", "medium"]);
      const at: Record<string, number> = {};
      for (let t = 0; t < TIMING.BOT_MAX_MS + 50; t += 50) {
        clock.advance(50);
        // someone dropping and coming back changes the state every time
        if (poke) c.setConnected("ana", t % 100 !== 0);
        for (const p of c.state.players) if (p.bot && p.bet > 0) at[p.id] ??= clock.now();
      }
      return at;
    };
    const calm = plays(false);
    expect(Object.keys(calm)).toHaveLength(3);
    expect(plays(true)).toEqual(calm);
    for (const t of Object.values(calm)) expect(t).toBeGreaterThanOrEqual(TIMING.BOT_MIN_MS);
  });
  it("sem nenhuma pessoa com fichas, os bots terminam depressa", () => {
    const lasts = (out: boolean) => {
      const { c, clock } = withBots(4, ["medium", "medium"]);
      c.state = { ...c.state, players: c.state.players.map((p) => (p.id === "ana" ? (out ? { ...p, chips: 0, outAt: 1 } : { ...p, bot: "medium" }) : p)) };
      if (!out) c.state = { ...c.state, players: [...c.state.players, { ...newPlayer({ id: "zeca", name: "zeca", connected: true }), chips: 5000 }] };
      c.setPaused(true);
      c.setPaused(false);
      const t0 = clock.now();
      while (c.state.round < 3 && c.state.phase !== "game_over") clock.advance(100);
      return clock.now() - t0;
    };
    expect(lasts(true)).toBeLessThan(lasts(false) * 0.6);
  });
  it("mesmo com pressa a banca abre todas as cartas antes da próxima rodada", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { c, clock } = withBots(seed, ["medium", "medium"]);
      c.state = { ...c.state, players: c.state.players.map((p) => (p.id === "ana" ? { ...p, chips: 0, outAt: 1 } : p)) };
      while (c.state.phase !== "result") clock.advance(20);
      const cards = c.state.house.length;
      const t0 = clock.now();
      while (c.state.phase === "result") clock.advance(20);
      expect(clock.now() - t0).toBeGreaterThanOrEqual((cards - 1) * TIMING.HOUSE_CARD_MS + 1000);
      expect(clock.now() - t0).toBeLessThan((cards - 1) * TIMING.HOUSE_CARD_MS + TIMING.RESULT_MS / 2);
    }
  });
});

describe("como os bots pensam", () => {
  const bot = (level: BotLevel, hand: string, chips = 90, bet = 10): VinteumPlayer => ({ ...newPlayer({ id: "bot:1", name: "Robô", bot: level, connected: true }), cards: cards(hand), chips, bet });
  const table = (up: string) => dealt({ ana: { cards: "2 3" } }, `${up} 7`);
  it("o difícil dobra com 11, para com 12 a 16 quando a banca está fraca e pede quando está forte", () => {
    const move = (hand: string, up: string, chips = 90) => botMove(table(up), bot("hard", hand, chips), () => 0.5);
    expect(move("5 6", "6")).toBe("double");
    expect(move("5 6", "6", 5)).toBe("hit");
    expect(move("10 6", "5")).toBe("stand");
    expect(move("10 6", "10")).toBe("hit");
    expect(move("10 2", "3")).toBe("hit");
    expect(move("10 7", "A")).toBe("stand");
    expect(move("A 6", "2")).toBe("hit");
    expect(move("A 7", "6")).toBe("stand");
    expect(move("A 7", "9")).toBe("hit");
  });
  it("a aposta sempre cabe nas fichas, até com uma só", () => {
    const rng = mulberry32(2);
    for (const level of ["easy", "medium", "hard"] as const) {
      for (let chips = 1; chips < 600; chips += 7) {
        const n = botBet({ ...bot(level, "", chips, 0) }, rng);
        expect(Number.isInteger(n) && n >= Math.min(MIN_BET, chips) && n <= chips).toBe(true);
      }
    }
  });
});

/** A whole match of bots only. Every state is checked on the way. */
function match(levels: BotLevel[], seed: number) {
  const clock = manualClock();
  let lobby: VinteumState = { ...createLobby(), hostId: "ana" };
  for (const level of levels) lobby = (addBotSeat<VinteumPlayer, VinteumState>(lobby, level, MAX_PLAYERS, ["A", "B", "C", "D", "E", "F"], newPlayer) as { ok: true; state: VinteumState }).state;
  lobby = { ...lobby, hostId: "ana" };
  const bad: string[] = [];
  const pile = new Map<string, number>(lobby.players.map((p) => [p.id, START_CHIPS]));
  let errors = 0;
  const c = new VinteumController(lobby, {
    rng: mulberry32(seed), now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer,
    onChange: (s) => {
      for (const p of s.players) {
        if (p.chips < 0 || !Number.isInteger(p.chips)) bad.push(`fichas ${p.chips}`);
        if (s.phase === "betting" || s.phase === "playing") {
          // what is on the table came from the pile, and nothing else
          if (p.chips + p.bet !== pile.get(p.id)) bad.push(`${p.id} tinha ${pile.get(p.id)} e tem ${p.chips}+${p.bet}`);
          if (canDouble(p) && p.done) bad.push("dobra depois de parar");
        }
        if (s.phase === "result" && p.bet > 0) {
          const pays = { natural: Math.ceil(p.bet * 1.5), win: p.bet, push: 0, lose: -p.bet, bust: -p.bet }[p.outcome!];
          if (p.gain !== pays || p.chips !== pile.get(p.id)! + pays) bad.push("pagamento");
          if (p.outcome === "bust" ? total(p.cards).points <= 21 : total(p.cards).points > 21) bad.push("estouro");
          pile.set(p.id, p.chips);
        }
      }
    },
  });
  const dispatch = c.dispatch.bind(c);
  c.dispatch = (id, m) => {
    const r = dispatch(id, m);
    if (!r.ok) errors++;
    return r;
  };
  c.dispatch("ana", { type: "start" });
  const ended = clock.runAll(20_000);
  return { s: c.state, ended, bad, errors, ms: clock.now() };
}

describe("partidas inteiras entre bots", () => {
  it("de 2 a 6 na mesa: sempre acabam, e nenhuma ficha aparece do nada", () => {
    for (let n = 2; n <= 6; n++) {
      for (let seed = 1; seed <= 40; seed++) {
        const r = match(Array.from({ length: n }, (_, i) => (["easy", "medium", "hard"] as const)[(i + seed) % 3]), seed * 11 + n);
        expect([n, seed, r.ended, r.s.phase, r.bad, r.errors]).toEqual([n, seed, true, "game_over", [], 0]);
        const chips = r.s.standings!.map((x) => x.chips);
        expect(chips).toEqual([...chips].sort((a, b) => b - a));
        expect(r.s.winnerId).toBe(r.s.standings![0].playerId);
      }
    }
  });
  it("mão a mão, o difícil perde menos pra banca que o médio, e o médio menos que o fácil", () => {
    // What each level gives away per 100 chips bet, over many rounds against the same house. Whole matches have too much luck
    // (and different bets) to tell the levels apart.
    const levels = ["easy", "medium", "hard"] as const;
    const net = { easy: 0, medium: 0, hard: 0 };
    const bet = { easy: 0, medium: 0, hard: 0 };
    const rng = mulberry32(77);
    let lobby: VinteumState = createLobby();
    for (const level of levels) lobby = (addBotSeat<VinteumPlayer, VinteumState>(lobby, level, MAX_PLAYERS, ["A", "B", "C"], newPlayer) as { ok: true; state: VinteumState }).state;
    const open = (startGame(lobby, 0) as { ok: true; state: VinteumState }).state;
    for (let round = 0; round < 25_000; round++) {
      let s = open;
      for (const p of open.players) s = (placeBet(s, p.id, 10, rng, 0) as { ok: true; state: VinteumState }).state;
      for (let [p] = waitingFor(s); p; [p] = waitingFor(s)) {
        const act = { hit, stand, double }[botMove(s, p, rng)];
        s = (act(s, p.id, 0) as { ok: true; state: VinteumState }).state;
      }
      for (const p of s.players) {
        net[p.bot!] += p.gain;
        bet[p.bot!] += p.bet;
      }
    }
    const lost = (l: (typeof levels)[number]) => (-100 * net[l]) / bet[l];
    expect(lost("hard")).toBeLessThan(lost("medium"));
    expect(lost("medium") + 1).toBeLessThan(lost("easy"));
    expect(lost("hard") + 2).toBeLessThan(lost("easy"));
  });
});
