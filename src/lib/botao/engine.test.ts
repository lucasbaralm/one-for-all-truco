import { describe, expect, it } from "vitest";
import { addBotSeat, joinSeat } from "@/lib/roomkit/seats";
import { BotaoResult, BotaoState, GOLDEN_TURNS, MAX_PLAYERS, TIMING, TURN_LIMIT, createLobby, flick, newPlayer, returnToLobby, setTarget, skipTurn, startGame, turnsLeft } from "./engine";
import { Point, Table, kickOff } from "./physics";

const ok = (r: BotaoResult) => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const lobby = (target = 3) => {
  let s = createLobby();
  for (const id of ["ana", "bia"]) s = ok(joinSeat(s, { id, name: id }, MAX_PLAYERS, newPlayer));
  return ok(setTarget(s, target));
};
/** ana = home, bia = away; rng 0 = home kicks off. */
const match = (target = 3, now = 1000) => ok(startGame(lobby(target), () => 0, now));
function place(ball: Point, placed: Record<number, Point>): Table {
  const parked = Array.from({ length: 10 }, (_, i) => ({ x: i < 5 ? 60 + i * 62 : 940 - (i - 5) * 62, y: i < 5 ? 610 : 30 }));
  return { buttons: parked.map((p, i) => placed[i] ?? p), ball };
}
const GOAL = place({ x: 900, y: 250 }, { 0: { x: 850, y: 250 } });
const OWN = place({ x: 100, y: 240 }, { 0: { x: 150, y: 240 } });
const NEAR = place({ x: 500, y: 320 }, { 0: { x: 440, y: 320 } });
const FOUL = place({ x: 700, y: 320 }, { 0: { x: 400, y: 320 }, 5: { x: 480, y: 320 } });
const FAR = place({ x: 700, y: 320 }, { 0: { x: 200, y: 200 } });
const at = (s: BotaoState, table: Table, more: Partial<BotaoState> = {}): BotaoState => ({ ...s, table, ...more });
const shoot = (s: BotaoState, vx = 1400, vy = 0) => flick(s, "ana", 0, vx, vy, s.busyUntil);

describe("antes da partida", () => {
  it("escolher os gols, só no saguão e só os da lista", () => {
    expect(lobby(5).target).toBe(5);
    expect(setTarget(lobby(), 4)).toEqual({ ok: false, error: "bad_target" });
    expect(setTarget(match(), 1)).toEqual({ ok: false, error: "not_in_lobby" });
  });
  it("cada um num lado, e quem começa é sorteado e tem um botão perto da bola", () => {
    const home = match();
    expect(home.players.map((p) => p.side)).toEqual(["home", "away"]);
    expect([home.turn, home.events]).toEqual(["home", [{ t: "start", p: "ana" }]]);
    expect(home.deadline).toBe(1000 + TIMING.AIM_MS);
    const away = ok(startGame(lobby(), () => 0.9, 0));
    expect(away.turn).toBe("away");
    expect(away.table).toEqual(kickOff("away"));
  });
});

describe("a vez", () => {
  it("tocou na bola: joga de novo, até 3 toques", () => {
    let s = at(match(), NEAR);
    for (const touches of [1, 2]) {
      s = ok(shoot(s, 420));
      expect([s.turn, s.touches, s.turnNo]).toEqual(["home", touches, 1]);
      s = at(s, NEAR);
    }
    s = ok(shoot(s, 420));
    expect([s.turn, s.touches, s.turnNo, s.events]).toEqual(["away", 0, 2, []]);
    expect(s.players[0].shots).toBe(3);
  });
  it("bater no rival antes da bola é falta: passa a vez", () => {
    const s = ok(shoot(at(match(), FOUL), 900));
    expect([s.turn, s.events, s.players[0].fouls]).toEqual(["away", [{ t: "foul", p: "ana" }], 1]);
  });
  it("não tocar em nada também passa a vez, sem falta", () => {
    const s = ok(shoot(at(match(), FAR), 300));
    expect([s.turn, s.events, s.players[0].fouls]).toEqual(["away", [{ t: "miss", p: "ana" }], 0]);
  });
  it("não vale: fora da vez, botão do rival, fraco demais, com a mesa em movimento, quem só assiste", () => {
    const s = at(match(), NEAR);
    const err = (r: BotaoResult) => (r.ok ? "ok" : r.error);
    expect(err(flick(s, "bia", 5, 900, 0, 2000))).toBe("not_your_turn");
    expect(err(flick(s, "zeca", 0, 900, 0, 2000))).toBe("not_your_turn");
    expect(err(flick(s, "ana", 5, 900, 0, 2000))).toBe("bad_flick");
    expect(err(flick(s, "ana", 0, 20, 0, 2000))).toBe("bad_flick");
    expect(err(flick(s, "ana", 0, "900", {}, 2000))).toBe("bad_flick");
    const next = ok(shoot(s, 420));
    expect(err(flick(next, "ana", 0, 900, 0, next.busyUntil - 1))).toBe("wait");
    expect(err(flick(next, "ana", 0, 900, 0, next.busyUntil))).toBe("ok");
    expect(err(flick(lobby(), "ana", 0, 900, 0, 0))).toBe("not_playing");
  });
  it("o replay leva a mesa de antes e o peteleco já arrumado, e a mesa fica ocupada enquanto ele passa", () => {
    const s = ok(shoot(at(match(), NEAR), 99_999));
    expect(s.replay).toMatchObject({ no: 1, from: NEAR, flick: { button: 0, vx: 1500, vy: 0 } });
    expect(s.busyUntil).toBe(1000 + s.replay!.ms + (s.events.some((e) => e.t === "goal") ? TIMING.GOAL_MS : TIMING.REST_MS));
    expect(s.deadline).toBe(s.busyUntil + TIMING.AIM_MS);
  });
  it("acabou o tempo: passa a vez", () => {
    const s = ok(skipTurn(match(), 40_000));
    expect([s.turn, s.turnNo, s.events, s.deadline]).toEqual(["away", 2, [{ t: "pass", p: "ana" }], 40_000 + TIMING.AIM_MS]);
    expect(skipTurn(lobby(), 0).ok).toBe(false);
  });
});

describe("gols", () => {
  it("quem levou dá a saída, com a mesa arrumada", () => {
    const s = ok(shoot(at(match(), GOAL)));
    expect(s.events).toEqual([{ t: "goal", p: "ana", own: false }]);
    expect(s.players.map((p) => p.goals)).toEqual([1, 0]);
    expect([s.turn, s.touches, s.turnNo]).toEqual(["away", 0, 2]);
    expect(s.table).toEqual(kickOff("away"));
  });
  it("gol contra: conta pro outro, e quem errou dá a saída", () => {
    const s = ok(shoot(at(match(), OWN), -1400));
    expect(s.events).toEqual([{ t: "goal", p: "bia", own: true }]);
    expect([s.players.map((p) => p.goals), s.turn]).toEqual([[0, 1], "home"]);
  });
  it("chegou no combinado: acabou, e a mesa mostra a bola na rede", () => {
    const s = ok(shoot(at(match(1), GOAL)));
    expect([s.phase, s.winnerId]).toEqual(["game_over", "ana"]);
    expect(s.events.map((e) => e.t)).toEqual(["goal", "end"]);
    expect(s.standings!.map((x) => [x.playerId, x.goals, x.shots])).toEqual([["ana", 1, 1], ["bia", 0, 0]]);
    expect(s.table.ball.x).toBeGreaterThan(1000);
  });
});

describe("o limite de vezes", () => {
  const late = (turnNo: number, goals: [number, number]) => {
    const s = match(5);
    return { ...s, turnNo, players: s.players.map((p, i) => ({ ...p, goals: goals[i] })) };
  };
  it("quem está na frente vence", () => {
    expect(ok(skipTurn(late(TURN_LIMIT - 1, [0, 2]), 0)).phase).toBe("playing");
    const s = ok(skipTurn(late(TURN_LIMIT, [0, 2]), 0));
    expect([s.phase, s.winnerId, s.standings![0].playerId]).toEqual(["game_over", "bia", "bia"]);
  });
  it("empatado: gol de ouro, e o próximo gol acaba com tudo", () => {
    const golden = ok(skipTurn(late(TURN_LIMIT, [1, 1]), 0));
    expect(golden.events).toEqual([{ t: "pass", p: "ana" }, { t: "golden" }]);
    expect([golden.phase, turnsLeft(golden)]).toEqual(["playing", 0]);
    const s = ok(shoot(at({ ...golden, turn: "home" }, GOAL)));
    expect([s.phase, s.winnerId]).toEqual(["game_over", "ana"]);
  });
  it("empatar no último lance também leva ao gol de ouro", () => {
    const s = ok(shoot(at(late(TURN_LIMIT, [0, 1]), GOAL)));
    expect([s.phase, s.events.map((e) => e.t)]).toEqual(["playing", ["goal", "golden"]]);
  });
  it("sem gol de ouro: empate, sem vencedor", () => {
    const s = ok(skipTurn(late(TURN_LIMIT + GOLDEN_TURNS, [1, 1]), 0));
    expect([s.phase, s.winnerId, s.events.at(-1)]).toEqual(["game_over", null, { t: "end", p: null }]);
  });
  it("conta quantas faltam", () => {
    expect([turnsLeft(late(1, [0, 0])), turnsLeft(late(TURN_LIMIT, [0, 0])), turnsLeft(late(TURN_LIMIT + 5, [0, 0]))]).toEqual([TURN_LIMIT, 1, 0]);
  });
});

describe("revanche", () => {
  it("volta ao saguão com quem está aqui, o bot e os gols combinados", () => {
    const over = ok(shoot(at(match(1), GOAL)));
    const gone = { ...over, players: over.players.map((p) => (p.id === "bia" ? { ...p, connected: false } : p)) };
    const s = returnToLobby(gone);
    expect([s.phase, s.players.map((p) => [p.id, p.goals]), s.target, s.gameNumber]).toEqual(["lobby", [["ana", 0]], 1, 1]);
    const bot = addBotSeat(s, "hard", MAX_PLAYERS, ["B"], newPlayer);
    expect(bot.ok && bot.state.players[1]).toMatchObject({ bot: "hard", side: "home", goals: 0 });
  });
});
