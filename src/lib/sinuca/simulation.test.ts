import { describe, expect, it } from "vitest";
import { type BotLevel, BOT_LEVELS } from "@/lib/roomkit/seats";
import { manualClock, mulberry32 } from "@/lib/testing/clock";
import { chooseShot, clearWay } from "./bot";
import { SinucaController } from "./controller";
import { type SinucaState, canPlace, createLobby, newPlayer, shoot, startGame, targetsOf } from "./engine";
import { type Table, playShot, tidyShot } from "./physics";

const put = (balls: Record<number, [number, number]>): Table => Array.from({ length: 16 }, (_, i) => (balls[i] ? { x: balls[i][0], y: balls[i][1] } : null));

/** A whole match between bots; every shot must be accepted by the rules. */
function match(levels: BotLevel[], seed: number) {
  const rng = mulberry32(seed);
  const players = levels.map((bot, i) => newPlayer({ id: `bot:${i}`, name: `B${i}`, bot, connected: true }));
  const first = startGame({ ...createLobby(), players }, rng, 0);
  if (!first.ok) throw new Error(first.error);
  let s: SinucaState = first.state;
  let shots = 0;
  let slowest = 0;
  while (s.phase === "playing") {
    if (++shots > 400) throw new Error(`a partida não acaba (semente ${seed})`);
    const p = s.players[s.turn];
    const t0 = performance.now();
    const shot = chooseShot(s, p.bot!, rng);
    slowest = Math.max(slowest, performance.now() - t0);
    const r = shoot(s, p.id, { ...shot, no: s.shotNo }, s.busyUntil);
    if (!r.ok) throw new Error(`${r.error} (semente ${seed}, ${JSON.stringify(shot)})`);
    s = r.state;
    // the cue ball always comes back, and nobody pockets a ball twice
    expect(s.table[0]).not.toBeNull();
    const down = s.table.filter((b) => b === null).length;
    expect(s.players.reduce((n, x) => n + x.balls, 0)).toBeLessThanOrEqual(down);
  }
  return { s, shots, slowest };
}

describe("sinuca: partidas inteiras de bots", () => {
  it("um contra um e em duplas, em todos os níveis, sempre acabam só com tacadas válidas", () => {
    for (const level of BOT_LEVELS) for (let seed = 1; seed <= 8; seed++) expect(match([level, level], seed).s.standings).toHaveLength(2);
    for (let seed = 1; seed <= 6; seed++) expect(match(["hard", "easy", "medium", "easy"], seed).s.standings).toHaveLength(4);
  }, 60_000);

  it("o difícil ganha do fácil com folga, e o médio também", () => {
    const wins = (a: BotLevel, b: BotLevel) => Array.from({ length: 24 }, (_, i) => match([a, b], 100 + i).s.winnerSide === 0).filter(Boolean).length;
    expect(wins("hard", "easy")).toBeGreaterThanOrEqual(19);
    expect(wins("medium", "easy")).toBeGreaterThanOrEqual(15);
  }, 60_000);

  it("pensa rápido: isto roda dentro do servidor", () => {
    const times = Array.from({ length: 6 }, (_, i) => match(["hard", "hard"], 200 + i).slowest);
    // the median, so that a busy machine doesn't fail the test
    expect(times.sort((a, b) => a - b)[3]).toBeLessThan(60);
  }, 60_000);
});

describe("sinuca: a cabeça do bot", () => {
  const scene = (balls: Record<number, [number, number]>, over: Partial<SinucaState> = {}): SinucaState => ({
    ...createLobby(), phase: "playing", players: ["a", "b"].map((id, i) => ({ ...newPlayer({ id, name: id, bot: "hard", connected: true }), side: i as 0 | 1 })), table: put(balls), broken: true, group: "solids", shotNo: 5, ...over,
  });

  it("mata a bola fácil dele, não a do rival", () => {
    const s = scene({ 0: [300, 300], 2: [120, 120], 9: [700, 100], 8: [800, 400] });
    const shot = chooseShot(s, "hard", () => 0.5);
    const r = playShot(s.table, tidyShot(shot.vx, shot.vy)!);
    expect([r.first, r.pocketed]).toEqual([2, [2]]);
  });

  it("com a branca na mão escolhe um lugar que vale", () => {
    const s = scene({ 0: [900, 450], 2: [120, 120], 9: [700, 100], 8: [800, 400] }, { hand: "anywhere" });
    const shot = chooseShot(s, "hard", () => 0.5);
    expect(shot.cue && canPlace(s, shot.cue)).toBe(true);
    const r = playShot(s.table.map((p, i) => (i === 0 ? shot.cue! : p)), tidyShot(shot.vx, shot.vy)!);
    expect(r.pocketed).toEqual([2]);
  });

  it("sem caminho reto ainda procura tocar na bola certa", () => {
    // the 2 is hidden behind the rival's 9
    const s = scene({ 0: [200, 250], 9: [260, 250], 2: [600, 250], 8: [800, 400] });
    expect(clearWay(s.table, s.table[0]!, s.table[2]!, [0, 2])).toBe(false);
    const shot = chooseShot(s, "hard", () => 0.5);
    expect(playShot(s.table, tidyShot(shot.vx, shot.vy)!).first).toBe(2);
    expect(targetsOf(s, 0)).toEqual([2]);
  });
});

describe("sinuca: o controlador", () => {
  function room(...bots: BotLevel[]) {
    const clock = manualClock();
    const seen: SinucaState[] = [];
    const c = new SinucaController(createLobby(), { rng: mulberry32(3), now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, onChange: (s) => seen.push(s) });
    c.dispatch("ana", { type: "join", name: "Ana" });
    for (const level of bots) c.dispatch("ana", { type: "add_bot", level });
    return { c, clock, seen };
  }

  it("com 3 não começa, com 2 bots e mais um sim", () => {
    const { c } = room("easy", "easy");
    expect(c.dispatch("ana", { type: "start" })).toEqual({ ok: false, error: "odd_players" });
    c.dispatch("ana", { type: "add_bot", level: "hard" });
    expect(c.dispatch("ana", { type: "swap_pairs" }).ok).toBe(true);
    expect(c.dispatch("bia", { type: "swap_pairs" })).toEqual({ ok: false, error: "not_host" });
    expect(c.dispatch("ana", { type: "start" }).ok).toBe(true);
  });

  it("o bot espera as bolas pararem; quem não joga em 45 s perde a vez; e a partida anda até o fim", () => {
    const { c, clock, seen } = room("hard");
    c.dispatch("ana", { type: "start" });
    let bot = 0;
    for (let i = 0; i < 4000 && c.state.phase === "playing"; i++) {
      const s = c.state;
      const at = clock.now();
      if (!s.players[s.turn].bot) {
        clock.advance(s.deadline - at - 1);
        expect(c.state).toBe(s);
        clock.advance(1);
        expect(c.state.events).toContainEqual({ t: "foul", p: "ana", why: "time" });
        continue;
      }
      clock.advance(Math.max(0, s.busyUntil - at) + TIMING_BOT_MIN - 1);
      expect(c.state).toBe(s);
      clock.advance(1100);
      expect(c.state.shotNo).toBe(s.shotNo + 1);
      bot++;
    }
    expect(c.state.phase).toBe("game_over");
    expect(bot).toBeGreaterThan(3);
    expect(clock.pending()).toBe(0);
    expect(seen.at(-1)).toBe(c.state);
  });

  it("quem caiu perde a vez em 8 s, e voltar antes devolve o tempo que faltava", () => {
    const { c, clock } = room("easy");
    c.dispatch("ana", { type: "start" });
    while (c.state.players[c.state.turn].bot) clock.advance(500);
    clock.advance(Math.max(0, c.state.busyUntil - clock.now()));
    const no = c.state.shotNo;
    c.setConnected("ana", false);
    clock.advance(7000);
    c.setConnected("ana", true);
    clock.advance(20_000);
    expect(c.state.shotNo).toBe(no);
    c.setConnected("ana", false);
    clock.advance(8000);
    expect(c.state.shotNo).toBe(no + 1);
    expect(c.state.events).toContainEqual({ t: "foul", p: "ana", why: "away" });
  });

  it("sala vazia para; quem volta tem o tempo inteiro", () => {
    const { c, clock } = room("easy");
    c.dispatch("ana", { type: "start" });
    while (c.state.players[c.state.turn].bot) clock.advance(500);
    c.setPaused(true);
    const s = c.state;
    clock.advance(600_000);
    expect(c.state).toBe(s);
    c.setPaused(false);
    expect(c.state.deadline).toBe(clock.now() + 45_000);
  });

  it("mensagem que não existe é recusada", () => {
    const { c } = room("easy");
    expect(c.dispatch("ana", { type: "voar" } as never)).toEqual({ ok: false, error: "unknown_message" });
  });
});

const TIMING_BOT_MIN = 900;
