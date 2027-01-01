import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/testing/clock";
import {
  HOLE_CHOICES, LIMIT, type MinigolfePlayer, type MinigolfeState, TIMING, UNFINISHED,
  byResult, callTime, createLobby, currentHole, goOn, land, newPlayer, nextLanding, parOf, putt, ready, restAt, returnToLobby, setHoles, startGame, toView, totalOf,
} from "./engine";
import { holeOf } from "./holes";

const NOW = 1_000_000;
const seat = (id: string, over = {}) => newPlayer({ id, name: id, connected: true, ...over });
function start(ids = ["ana", "bia"], course = ["passo", "patos", "caracol"]): MinigolfeState {
  const lobby = { ...createLobby(), holes: 3, players: ids.map((id) => seat(id)), hostId: ids[0] };
  const r = startGame(lobby, mulberry32(1), NOW);
  if (!r.ok) throw new Error(r.error);
  const tee = holeOf(course[0]).tee;
  return { ...r.state, course, players: r.state.players.map((p) => ({ ...p, ball: { ...tee } })) };
}
const set = (s: MinigolfeState, id: string, over: Partial<MinigolfePlayer>): MinigolfeState => ({ ...s, players: s.players.map((p) => (p.id === id ? { ...p, ...over } : p)) });
const me = (s: MinigolfeState, id = "ana") => s.players.find((p) => p.id === id)!;
function must(r: ReturnType<typeof putt>): MinigolfeState {
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
/** Puts the ball right before the cup and putts it in; returns the state with everything stopped. */
function sink(s: MinigolfeState, id: string, now: number): MinigolfeState {
  const { cup } = currentHole(s);
  const next = must(putt(set(s, id, { ball: { x: cup.x - 60, y: cup.y } }), id, 250, 0, now - s.startedAt, now));
  return land(next, nextLanding(next)!);
}

describe("começo", () => {
  it("todo mundo na saída do primeiro buraco, com o tempo correndo", () => {
    const s = start();
    expect(s).toMatchObject({ phase: "playing", hole: 0, startedAt: NOW, deadline: NOW + TIMING.HOLE_MS, gameNumber: 1 });
    for (const p of s.players) expect(p).toMatchObject({ ball: holeOf("passo").tee, strokes: 0, done: false, rolling: false, card: [] });
    expect(s.events.map((e) => e.t)).toEqual(["start", "hole"]);
  });
  it("o campo tem o tamanho escolhido, só na sala de espera", () => {
    for (const n of HOLE_CHOICES) {
      const r = setHoles(createLobby(), n);
      expect(r.ok && r.state.holes).toBe(n);
    }
    expect(setHoles(createLobby(), 4)).toEqual({ ok: false, error: "bad_holes" });
    expect(setHoles(start(), 3)).toEqual({ ok: false, error: "not_in_lobby" });
  });
});

describe("a tacada", () => {
  it("conta na hora, mas a bola só chega quando para", () => {
    const s = must(putt(start(), "ana", 300, 40, 500, NOW + 520));
    expect(me(s)).toMatchObject({ strokes: 1, rolling: true, ball: holeOf("passo").tee, roll: { no: 1, vx: 300, vy: 40, at: 500, how: "rest" } });
    const stop = NOW + restAt(me(s).roll!);
    expect(nextLanding(s)).toBe(stop);
    expect(land(s, stop - 1)).toBe(s);
    const after = land(s, stop);
    expect(me(after)).toMatchObject({ rolling: false, ball: me(s).roll!.end, strokes: 1 });
    expect(nextLanding(after)).toBeNull();
  });
  it("vários tacam ao mesmo tempo e cada bola tem a sua hora", () => {
    let s = must(putt(start(), "ana", 900, 40, 100, NOW + 100));
    s = must(putt(s, "bia", 100, 0, 200, NOW + 200));
    const next = land(s, nextLanding(s)!);
    expect([me(next).rolling, me(next, "bia").rolling]).toEqual([true, false]);
  });
  it("recusa: rolando, já terminou, fora da sala, fraca, sem partida, fora do tempo", () => {
    const s = start();
    const error = (r: ReturnType<typeof putt>) => (r.ok ? "ok" : r.error);
    const rolling = must(putt(s, "ana", 300, 0, 0, NOW));
    expect(error(putt(rolling, "ana", 300, 0, 0, NOW + 10))).toBe("wait");
    expect(error(putt(set(s, "ana", { done: true }), "ana", 300, 0, 0, NOW))).toBe("already_done");
    expect(error(putt(s, "zeca", 300, 0, 0, NOW))).toBe("not_in_room");
    expect(error(putt(s, "ana", 3, 0, 0, NOW))).toBe("bad_putt");
    expect(error(putt(s, "ana", "300", 0, 0, NOW))).toBe("bad_putt");
    expect(error(putt(createLobby(), "ana", 300, 0, 0, NOW))).toBe("not_playing");
    expect(error(putt(s, "ana", 300, 0, 0, s.deadline))).toBe("time_over");
  });
  it("vale o instante que a pessoa viu, só um pouco atrasado e nunca no futuro", () => {
    const at = (seen: unknown, now = 5000) => me(must(putt(start(), "ana", 300, 0, seen, NOW + now))).roll!.at;
    expect(at(4900)).toBe(4900);
    expect(at(1000)).toBe(5000 - TIMING.LAG_MS);
    expect(at(9000)).toBe(5000);
    expect(at("x")).toBe(5000);
    expect(at(-50, 100)).toBe(0);
  });
  it("a força passa do limite? O servidor corta", () => {
    const { vx, vy } = me(must(putt(start(), "ana", 9000, 0, 0, NOW))).roll!;
    expect([vx, vy]).toEqual([980, 0]);
  });
});

describe("água, limite e tempo", () => {
  const lake = () => {
    const s = start(["ana", "bia"], ["patos", "passo", "caracol"]);
    return set(s, "ana", { ball: { x: 250, y: 187 } });
  };
  it("na água: volta pra onde estava e perde uma tacada a mais", () => {
    const s = must(putt(lake(), "ana", 600, 0, 0, NOW));
    expect(me(s).roll!.how).toBe("water");
    const after = land(s, nextLanding(s)!);
    expect(me(after)).toMatchObject({ ball: { x: 250, y: 187 }, strokes: 2, dives: 1, done: false });
    expect(after.events).toEqual([{ t: "dive", p: "ana" }]);
  });
  it(`${LIMIT} tacadas sem fechar valem ${UNFINISHED}, e a água pode estourar o limite`, () => {
    const seventh = must(putt(set(start(), "ana", { strokes: LIMIT - 1 }), "ana", 200, 0, 0, NOW));
    expect(me(land(seventh, nextLanding(seventh)!))).toMatchObject({ strokes: UNFINISHED, done: true, holed: false });
    const wet = must(putt(set(lake(), "ana", { strokes: LIMIT - 2 }), "ana", 600, 0, 0, NOW));
    const after = land(wet, nextLanding(wet)!);
    expect(me(after)).toMatchObject({ strokes: UNFINISHED, done: true });
    expect(after.events.map((e) => e.t)).toEqual(["dive", "limit"]);
  });
  it(`fechar na ${LIMIT}ª ainda vale`, () => {
    expect(me(sink(set(start(), "ana", { strokes: LIMIT - 1 }), "ana", NOW))).toMatchObject({ strokes: LIMIT, holed: true, done: true });
  });
  it("o tempo acaba: quem está parado fica sem fechar, quem está rolando ainda pode cair no buraco", () => {
    const s = start(["ana", "bia", "caio"]);
    const end = s.deadline;
    const { cup } = currentHole(s);
    let r = must(putt(set(s, "ana", { ball: { x: cup.x - 60, y: cup.y } }), "ana", 250, 0, end - 10 - NOW, end - 10));
    r = must(putt(r, "bia", 200, 0, end - 10 - NOW, end - 10));
    const out = callTime(r, end);
    expect(out.phase).toBe("playing");
    expect([me(out, "caio").strokes, me(out).done, me(out, "bia").done]).toEqual([UNFINISHED, false, false]);
    expect(callTime(out, end)).toBe(out);
    let last = out;
    for (let t = nextLanding(last); t !== null; t = nextLanding(last)) last = land(last, t);
    expect(last.phase).toBe("card");
    expect(last.players.map((p) => p.card)).toEqual([[1], [UNFINISHED], [UNFINISHED]]);
  });
});

describe("cartão, próximo buraco e fim", () => {
  it("todo mundo fechou: cartão, quem ganhou o buraco e o próximo", () => {
    let s = sink(set(start(), "bia", { strokes: 2 }), "ana", NOW);
    expect(s.phase).toBe("playing");
    expect(s.events).toEqual([{ t: "ace", p: "ana" }]);
    s = sink(s, "bia", NOW + 5000);
    expect(s).toMatchObject({ phase: "card" });
    expect(s.players.map((p) => [p.card, p.won, p.aces])).toEqual([[[1], 1, 1], [[3], 0, 0]]);
    expect(s.events).toEqual([{ t: "holed", p: "bia", strokes: 3 }, { t: "won", p: "ana", strokes: 1 }]);
    const next = goOn(s, NOW + 20_000);
    expect(next).toMatchObject({ phase: "playing", hole: 1, startedAt: NOW + 20_000 });
    for (const p of next.players) expect(p).toMatchObject({ ball: holeOf("patos").tee, strokes: 0, done: false, holed: false });
    expect(me(next).roll!.no).toBe(1); // the number keeps counting: a screen never takes an old putt for a new one
  });
  it("empatados no buraco: ninguém ganha o buraco", () => {
    const s = sink(sink(start(), "ana", NOW), "bia", NOW + 3000);
    expect(s.events.at(-1)).toEqual({ t: "won", p: null, strokes: 1 });
    expect(s.players.map((p) => p.won)).toEqual([0, 0]);
  });
  it("'pronto' de todos que estão aqui adianta; robô e quem caiu não seguram", () => {
    let s = start(["ana", "bia", "caio"]);
    s = { ...s, players: [...s.players, seat("bot:1", { bot: "easy" })] };
    s = callTime(set(s, "caio", { connected: false }), s.deadline);
    expect(s.phase).toBe("card");
    const one = must(ready(s, "ana", NOW));
    expect(one.phase).toBe("card");
    expect(must(ready(one, "ana", NOW))).toBe(one);
    expect(must(ready(one, "bia", NOW))).toMatchObject({ phase: "playing", hole: 1 });
    expect(ready(s, "zeca", NOW)).toEqual({ ok: false, error: "not_playing" });
  });
  const finish = (cards: number[][], won: number[]) => {
    const s = { ...start(cards.map((_, i) => `p${i}`)), phase: "card" as const, hole: 2 };
    return goOn({ ...s, players: s.players.map((p, i) => ({ ...p, card: cards[i], won: won[i] })) }, NOW);
  };
  it("menos tacadas vence", () => {
    const s = finish([[2, 3, 5], [1, 3, 4], [8, 8, 8]], [0, 2, 0]);
    expect(s).toMatchObject({ phase: "game_over", winnerId: "p1" });
    expect(s.standings!.map((x) => [x.playerId, x.strokes])).toEqual([["p1", 8], ["p0", 10], ["p2", 24]]);
  });
  it("empate em tacadas: vale quem ganhou mais buracos; ainda igual, é empate", () => {
    expect(finish([[1, 5, 4], [3, 3, 4]], [1, 1]).winnerId).toBeNull();
    expect(finish([[4, 3, 3], [2, 4, 4]], [2, 1]).winnerId).toBe("p0");
    expect(byResult({ strokes: 9, won: 0 }, { strokes: 10, won: 5 })).toBeLessThan(0);
  });
  it("revanche: volta pra sala com a mesma escolha e quem ainda está aqui", () => {
    const s = set(finish([[2, 3, 5], [1, 3, 4]], [0, 2]), "p1", { connected: false });
    const back = returnToLobby(s);
    expect(back).toMatchObject({ phase: "lobby", holes: 3, hostId: "p0", standings: null, gameNumber: 1 });
    expect(back.players.map((p) => [p.id, p.card])).toEqual([["p0", []]]);
  });
  it("contas do cartão", () => {
    expect(totalOf({ card: [2, 3, 8] })).toBe(13);
    expect([parOf(["passo", "patos", "caracol"]), parOf(["passo", "patos", "caracol"], 1)]).toEqual([9, 2]);
  });
  it("a visão é igual pra todos e leva o relógio do servidor", () => {
    const s = start();
    expect(toView(s, "ana", 5, 4)).toEqual({ ...s, now: 5, rate: 4 });
    expect(toView(s, null, 5, 4)).toEqual(toView(s, "bia", 5, 4));
  });
});
