import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/testing/clock";
import { DRY_LIMIT, type SinucaState, TIMING, type Verdict, canPlace, createLobby, judge, leftOf, loseTurn, newPlayer, returnToLobby, shoot, startGame, swapPairs, targetsOf, toView } from "./engine";
import { type Table } from "./physics";

const put = (balls: Record<number, [number, number]>): Table => Array.from({ length: 16 }, (_, i) => (balls[i] ? { x: balls[i][0], y: balls[i][1] } : null));
const lobby = (...names: string[]): SinucaState => ({ ...createLobby(), hostId: names[0], players: names.map((n) => newPlayer({ id: n, name: n, connected: true })) });
function started(names = ["ana", "bia"], seed = 1): SinucaState {
  const r = startGame(lobby(...names), mulberry32(seed), 0);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
/** Ana (seat 0) to play on this table, after the break. */
const scene = (balls: Record<number, [number, number]>, over: Partial<SinucaState> = {}): SinucaState => ({ ...started(), table: put(balls), turn: 0, broken: true, hand: null, ...over });
function play(s: SinucaState, vx: number, vy: number, cue?: { x: number; y: number }): SinucaState {
  const r = shoot(s, s.players[s.turn].id, { no: s.shotNo, vx, vy, cue }, s.busyUntil);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
const kinds = (s: SinucaState) => s.events.map((e) => e.t);
const foulOf = (s: SinucaState) => s.events.find((e) => e.t === "foul");

describe("sinuca: sala e começo", () => {
  it("2 ou 4 jogam; 3 não", () => {
    expect(startGame(lobby("a", "b", "c"), mulberry32(1), 0)).toEqual({ ok: false, error: "odd_players" });
    expect(started(["a", "b", "c", "d"]).players.map((p) => p.side)).toEqual([0, 1, 0, 1]);
  });

  it("começa com o triângulo, a branca na mão atrás da linha e qualquer um pode abrir", () => {
    const s = started();
    expect([s.phase, s.hand, s.broken, s.group, s.shotNo]).toEqual(["playing", "line", false, null, 1]);
    expect(new Set(Array.from({ length: 20 }, (_, i) => started(undefined, i).turn))).toEqual(new Set([0, 1]));
    expect(targetsOf(s, 0)).toHaveLength(15);
  });

  it("trocar as duplas passa pelas três combinações, só com 4 e só na sala", () => {
    let s = lobby("a", "b", "c", "d");
    const seen = new Set<string>();
    for (let i = 0; i < 3; i++) {
      seen.add([s.players[0].id, s.players[2].id].join(""));
      const r = swapPairs(s);
      if (r.ok) s = r.state;
    }
    expect(seen).toEqual(new Set(["ac", "ad", "ab"]));
    expect(s.players.map((p) => p.id)).toEqual(["a", "b", "c", "d"]);
    expect(swapPairs(lobby("a", "b"))).toEqual({ ok: false, error: "need_four" });
    expect(swapPairs(started(["a", "b", "c", "d"]))).toEqual({ ok: false, error: "not_in_lobby" });
  });

  it("voltar para a sala guarda quem está conectado e zera os números", () => {
    const s = started();
    const back = returnToLobby({ ...s, players: s.players.map((p) => ({ ...p, balls: 3, connected: p.id === "bia" })) });
    expect([back.phase, back.hostId, back.players.map((p) => [p.id, p.balls]), back.gameNumber]).toEqual(["lobby", "bia", [["bia", 0]], 1]);
  });

  it("tudo é público", () => {
    const s = started();
    expect(toView(s, null)).toBe(s);
  });
});

describe("sinuca: o juiz", () => {
  const r = (over: Partial<Parameters<typeof judge>[0]> = {}) => ({ first: 1, pocketed: [] as number[], rail: true, railed: 1, ...over });
  const set = { broken: true, mine: "solids" as const, left: 3 };
  const open = { broken: true, mine: null, left: 7 };
  const opening = { broken: false, mine: null, left: 7 };
  const verdict = (v: Partial<Verdict>): Verdict => ({ foul: null, keep: false, group: null, spotEight: false, over: null, ...v });

  it("a saída: vale matar ou mandar bolas às tabelas; a 8 volta; os grupos esperam", () => {
    expect(judge(r({ railed: 3 }), opening)).toEqual(verdict({}));
    expect(judge(r({ railed: 2 }), opening)).toEqual(verdict({ foul: "break" }));
    expect(judge(r({ railed: 0, pocketed: [11] }), opening)).toEqual(verdict({ keep: true }));
    expect(judge(r({ pocketed: [8] }), opening)).toEqual(verdict({ keep: true, spotEight: true }));
    expect(judge(r({ pocketed: [8, 0] }), opening)).toEqual(verdict({ foul: "scratch", spotEight: true }));
    expect(judge(r({ first: null, railed: 0 }), opening)).toEqual(verdict({ foul: "nothing" }));
    // any ball first, even the 8 of a badly hit triangle
    expect(judge(r({ first: 8, railed: 5 }), opening).foul).toBeNull();
  });

  it("mesa aberta: a primeira que cai escolhe o grupo, e a 8 não pode ser tocada antes", () => {
    expect(judge(r({ first: 9, pocketed: [3, 12] }), open)).toEqual(verdict({ keep: true, group: "solids" }));
    expect(judge(r({ first: 3, pocketed: [12] }), open)).toEqual(verdict({ keep: true, group: "stripes" }));
    expect(judge(r({ first: 8, pocketed: [12] }), open)).toEqual(verdict({ foul: "wrong" }));
    expect(judge(r({ pocketed: [3, 0] }), open)).toEqual(verdict({ foul: "scratch" }));
    expect(judge(r(), open)).toEqual(verdict({}));
  });

  it("com grupo: matar a sua mantém a vez; matar só a do rival passa", () => {
    expect(judge(r({ pocketed: [2] }), set).keep).toBe(true);
    expect(judge(r({ pocketed: [2, 10] }), set).keep).toBe(true);
    expect(judge(r({ pocketed: [10] }), set)).toEqual(verdict({}));
  });

  it("as faltas, na ordem em que se contam", () => {
    expect(judge(r({ first: 9, pocketed: [0] }), set).foul).toBe("scratch");
    expect(judge(r({ first: null, rail: false }), set).foul).toBe("nothing");
    expect(judge(r({ first: 9 }), set).foul).toBe("wrong");
    expect(judge(r({ first: 8 }), set).foul).toBe("wrong");
    expect(judge(r({ rail: false }), set).foul).toBe("rail");
    expect(judge(r({ rail: false, pocketed: [2] }), set).foul).toBeNull();
    expect(judge(r({ first: 9, pocketed: [2] }), set)).toEqual(verdict({ foul: "wrong" }));
  });

  it("a 8: antes da hora ou com falta perde, por último ganha", () => {
    expect(judge(r({ pocketed: [8] }), set).over).toEqual({ won: false, why: "eight_early" });
    expect(judge(r({ pocketed: [2, 8] }), { ...set, left: 1 }).over).toEqual({ won: false, why: "eight_early" });
    expect(judge(r({ first: 4, pocketed: [8] }), open).over).toEqual({ won: false, why: "eight_early" });
    const last = { ...set, left: 0 };
    expect(judge(r({ first: 8, pocketed: [8] }), last)).toEqual(verdict({ over: { won: true, why: "eight" } }));
    expect(judge(r({ first: 8, pocketed: [8, 0] }), last).over).toEqual({ won: false, why: "eight_foul" });
    expect(judge(r({ first: 9, pocketed: [8] }), last).over).toEqual({ won: false, why: "eight_foul" });
    // the last ones to go: the 8 is the only right one, and missing it is just a foul
    expect(judge(r({ first: 9 }), last)).toEqual(verdict({ foul: "wrong" }));
    expect(judge(r({ first: 8, pocketed: [0] }), last)).toEqual(verdict({ foul: "scratch" }));
  });
});

describe("sinuca: jogando na mesa", () => {
  it("abrir o jogo: a mesa se espalha, a tacada fica para o replay e a vez obedece ao relógio", () => {
    const s = started();
    const after = play(s, 3300, 0, { x: 200, y: 246 });
    expect(after.broken).toBe(true);
    expect(after.replay).toMatchObject({ no: 1, p: s.players[s.turn].id, shot: { vx: 3300, vy: 0 } });
    expect(after.replay!.from[0]).toEqual({ x: 200, y: 246 });
    expect(after.busyUntil).toBe(TIMING.STROKE_MS + after.replay!.ms + TIMING.REST_MS);
    expect(after.deadline).toBe(after.busyUntil + TIMING.AIM_MS);
    const me = after.players[after.turn].id;
    expect(shoot(after, me, { no: after.shotNo, vx: 500, vy: 0 }, after.busyUntil - 1)).toEqual({ ok: false, error: "wait" });
    expect(shoot(after, me, { no: 1, vx: 500, vy: 0 }, after.busyUntil)).toEqual({ ok: false, error: "wait" });
  });

  it("matar na mesa aberta dá os grupos aos dois lados e a vez continua", () => {
    const s = play(scene({ 0: [200, 200], 3: [80, 80], 8: [700, 300], 9: [800, 100] }), -700, -700);
    expect(kinds(s)).toEqual(["pocket", "groups"]);
    expect([s.group, s.turn, s.run, leftOf(s, 0), leftOf(s, 1)]).toEqual(["solids", 0, 1, 0, 1]);
    expect(s.players[0]).toMatchObject({ balls: 1, shots: 1, best: 1 });
    expect(targetsOf(s, 0)).toEqual([8]);
    expect(targetsOf(s, 1)).toEqual([9]);
  });

  it("quem joga do lado 1 também leva o grupo certo", () => {
    const s = play(scene({ 0: [200, 200], 3: [80, 80], 8: [700, 300], 9: [800, 100] }, { turn: 1 }), -700, -700);
    expect([s.group, leftOf(s, 1), leftOf(s, 0)]).toEqual(["stripes", 0, 1]);
  });

  it("a branca caiu: falta, ela volta para a mesa e o rival a põe onde quiser", () => {
    const s = play(scene({ 0: [100, 100], 3: [600, 300], 8: [700, 300] }), -500, -500);
    expect(foulOf(s)).toMatchObject({ p: "ana", why: "scratch" });
    expect([s.turn, s.hand, s.table[0]]).toEqual([1, "anywhere", { x: 210, y: 250 }]);
    expect(s.players[0].fouls).toBe(1);
    expect(canPlace(s, { x: 900, y: 450 })).toBe(true);
    expect(canPlace(s, { x: 600, y: 310 })).toBe(false);
    expect(shoot(s, "bia", { no: s.shotNo, vx: 500, vy: 0, cue: { x: 600, y: 310 } }, s.busyUntil)).toEqual({ ok: false, error: "bad_place" });
    const next = play(s, 1200, 40, { x: 500, y: 300 });
    expect(next.replay!.from[0]).toEqual({ x: 500, y: 300 });
    expect(next.hand).toBeNull();
  });

  it("sem a branca na mão ninguém a muda de lugar, e na saída ela fica atrás da linha", () => {
    const s = scene({ 0: [100, 100], 3: [600, 300] });
    expect(shoot(s, "ana", { no: s.shotNo, vx: 500, vy: 0, cue: { x: 300, y: 300 } }, s.busyUntil)).toEqual({ ok: false, error: "bad_place" });
    const b = started();
    const id = b.players[b.turn].id;
    expect(shoot(b, id, { no: 1, vx: 500, vy: 0, cue: { x: 300, y: 250 } }, 0)).toEqual({ ok: false, error: "bad_place" });
    expect(shoot(b, id, { no: 1, vx: 500, vy: 0, cue: "x" }, 0)).toEqual({ ok: false, error: "bad_place" });
  });

  it("não acertar nada, tocar na errada e não chegar à tabela são faltas", () => {
    const balls: Record<number, [number, number]> = { 0: [300, 250], 1: [500, 250], 9: [300, 400], 8: [800, 100] };
    expect(foulOf(play(scene(balls, { group: "solids" }), -200, 0))).toMatchObject({ why: "nothing" });
    expect(foulOf(play(scene(balls, { group: "solids" }), 0, 600))).toMatchObject({ why: "wrong" });
    expect(foulOf(play(scene(balls, { group: "solids" }), 330, 0))).toMatchObject({ why: "rail" });
    const fair = play(scene(balls, { group: "solids" }), 1200, 60);
    expect([foulOf(fair), kinds(fair), fair.turn, fair.hand]).toEqual([undefined, ["pass"], 1, null]);
  });

  it("matar a 8 por último ganha; antes da hora perde", () => {
    const eight: Record<number, [number, number]> = { 0: [200, 200], 8: [80, 80], 9: [800, 100] };
    const won = play(scene(eight, { group: "solids" }), -700, -700);
    expect([won.phase, won.winnerSide, won.winnerId]).toEqual(["game_over", 0, "ana"]);
    expect(won.events.at(-1)).toEqual({ t: "end", side: 0, why: "eight" });
    expect(won.standings!.map((s) => [s.name, s.balls])).toEqual([["ana", 1], ["bia", 0]]);
    const early = play(scene({ ...eight, 1: [600, 300] }, { group: "solids" }), -700, -700);
    // the cue ball touched the 8 first: it is a foul too
    expect([early.phase, early.winnerId, early.events.at(-1)]).toEqual(["game_over", "bia", { t: "end", side: 1, why: "eight_foul" }]);
    expect(early.standings!.map((s) => [s.name, s.balls])).toEqual([["bia", 0], ["ana", 0]]);
  });

  it("a 8 que cai na saída volta para o lugar dela", () => {
    const s = play({ ...scene({ 0: [200, 200], 8: [80, 80], 9: [800, 100], 1: [730, 250] }), broken: false, hand: null }, -700, -700);
    expect(kinds(s)).toEqual(["spot"]);
    expect(s.table[8]).toEqual({ x: 758, y: 250 });
    expect([s.phase, s.turn, s.group]).toEqual(["playing", 0, null]);
  });

  it("perder o tempo é falta; na saída, o próximo também abre de trás da linha", () => {
    const s = scene({ 0: [100, 100], 3: [600, 300] });
    const late = loseTurn(s, 50);
    expect(late.ok && [late.state.turn, late.state.hand, late.state.events, late.state.shotNo]).toEqual([1, "anywhere", [{ t: "foul", p: "ana", why: "time" }], s.shotNo + 1]);
    const b = loseTurn(started(), 50);
    expect(b.ok && b.state.hand).toBe("line");
    const gone = loseTurn({ ...s, players: s.players.map((p) => ({ ...p, connected: p.id !== "ana" })) }, 0);
    expect(gone.ok && gone.state.events).toEqual([{ t: "foul", p: "ana", why: "away" }]);
  });

  it("em duplas a vez passa por todos, alternando os lados, e os dois ganham", () => {
    const four = started(["a", "b", "c", "d"]);
    let s: SinucaState = { ...four, table: put({ 0: [300, 250], 1: [500, 250], 8: [800, 100], 9: [80, 80] }), turn: 0, broken: true, hand: null, group: "solids" };
    const order: string[] = [];
    for (let i = 0; i < 5; i++) {
      order.push(s.players[s.turn].id);
      const r = loseTurn(s, 0);
      if (r.ok) s = r.state;
    }
    expect(order).toEqual(["a", "b", "c", "d", "a"]);
    const won = play({ ...s, turn: 2, group: "solids", table: put({ 0: [200, 200], 8: [80, 80], 9: [800, 100] }) }, -700, -700);
    expect([won.winnerSide, won.winnerId, won.standings!.map((p) => p.side)]).toEqual([0, "a", [0, 0, 1, 1]]);
  });

  it("muitas vezes seguidas sem cair nada: ganha quem tem menos bolas, igual é empate", () => {
    const dry = (group: SinucaState["group"], balls: Record<number, [number, number]>) => {
      let s = scene({ 0: [300, 250], ...balls }, { group });
      for (let i = 0; i < DRY_LIMIT; i++) {
        const r = loseTurn(s, 0);
        if (r.ok) s = r.state;
      }
      return s;
    };
    const less = dry("solids", { 1: [500, 250], 9: [600, 400], 10: [700, 400], 8: [800, 100] });
    expect([less.phase, less.winnerId, less.events.at(-1)]).toEqual(["game_over", "ana", { t: "end", side: 0, why: "dry" }]);
    const same = dry("solids", { 1: [500, 250], 9: [600, 400], 8: [800, 100] });
    expect([same.phase, same.winnerId, same.winnerSide]).toEqual(["game_over", null, null]);
    expect(same.standings).toHaveLength(2);
  });

  it("só quem está na vez joga, com uma tacada de verdade", () => {
    const s = scene({ 0: [300, 250], 1: [500, 250] });
    expect(shoot(s, "bia", { no: s.shotNo, vx: 500, vy: 0 }, 0)).toEqual({ ok: false, error: "not_your_turn" });
    expect(shoot(s, "ana", { no: s.shotNo, vx: 5, vy: 0 }, 0)).toEqual({ ok: false, error: "bad_shot" });
    expect(shoot(createLobby(), "ana", { no: 1, vx: 500, vy: 0 }, 0)).toEqual({ ok: false, error: "not_playing" });
  });
});
