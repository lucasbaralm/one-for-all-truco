import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { addBotSeat, joinSeat } from "@/lib/roomkit/seats";
import {
  FIELDS,
  FIELD_IDS,
  type FieldId,
  MAX_PLAYERS,
  type MinasResult,
  type MinasState,
  TIMING,
  around,
  botSquare,
  createLobby,
  layField,
  newPlayer,
  openAround,
  openSquare,
  percentOf,
  returnToLobby,
  setField,
  startGame,
  timeUp,
  toView,
  toggleFlag,
} from "./engine";

const must = (r: MinasResult): MinasState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const lobby = (names: string[], field: FieldId = "small") => {
  let s = must(setField(createLobby(), field));
  for (const name of names) s = must(joinSeat(s, { id: name, name }, MAX_PLAYERS, newPlayer));
  return s;
};
const T0 = 1_000_000;
const GO = T0 + TIMING.COUNTDOWN_MS;
const started = (names = ["ana", "bia"], field: FieldId = "small", seed = 7) => must(startGame(lobby(names, field), mulberry32(seed), T0));
const of = (s: MinasState, id: string) => s.players.find((p) => p.id === id)!;
const mineOf = (s: MinasState, id = "ana") => s.mines.findIndex((m, i) => m && !of(s, id).open[i]);
const safeOf = (s: MinasState, id = "ana") => s.mines.findIndex((m, i) => !m && !of(s, id).open[i]);

/** 9x9 with mines exactly where I want them, and only the middle open. */
function custom(mines: number[], open: number[] = []): MinasState {
  const s = started();
  const board = Array.from({ length: 81 }, (_, i) => mines.includes(i));
  return { ...s, mines: board, players: s.players.map((p) => ({ ...p, open: board.map((_, i) => open.includes(i)) })) };
}

describe("o campo", () => {
  it("tem o número certo de minas, e o meio está sempre livre e já aberto", () => {
    for (const field of FIELD_IDS) {
      const { cols, rows, mines: count } = FIELDS[field];
      const middle = Math.floor(rows / 2) * cols + Math.floor(cols / 2);
      for (let seed = 1; seed <= 120; seed++) {
        const { mines, open } = layField(field, mulberry32(seed));
        expect(mines).toHaveLength(cols * rows);
        expect(mines.filter(Boolean)).toHaveLength(count);
        expect([middle, ...around(field, middle)].some((i) => mines[i])).toBe(false);
        expect(open[middle] && around(field, middle).every((i) => open[i])).toBe(true);
        expect(open.some((o, i) => o && mines[i])).toBe(false);
        // Never born finished.
        expect(open.filter(Boolean).length).toBeLessThan(cols * rows - count);
      }
    }
  });
  it("os vizinhos param nas bordas", () => {
    expect(around("small", 0)).toEqual([1, 9, 10]);
    expect(around("small", 40)).toHaveLength(8);
    expect(around("large", 16 * 14 - 1)).toHaveLength(3);
    expect(around("medium", 12)).toEqual([0, 1, 13, 24, 25]);
  });
  it("a sala escolhe o campo só antes de começar", () => {
    expect(must(setField(createLobby(), "large")).field).toBe("large");
    expect(setField(createLobby(), "huge")).toEqual({ ok: false, error: "bad_field" });
    expect(setField(started(), "large")).toEqual({ ok: false, error: "not_in_lobby" });
  });
});

describe("começar", () => {
  it("todo mundo recebe o mesmo campo e a mesma clareira, em cópias separadas", () => {
    const s = started(["ana", "bia", "caio"]);
    expect([s.phase, s.startAt, s.gameNumber]).toEqual(["playing", GO, 1]);
    expect(of(s, "bia").open).toEqual(of(s, "ana").open);
    const after = must(openSquare(s, "ana", safeOf(s), GO));
    expect(of(after, "bia")).toBe(of(s, "bia"));
    expect(percentOf(after, of(after, "ana"))).toBeGreaterThan(percentOf(after, of(after, "bia")));
  });
  it("antes da contagem acabar ninguém mexe", () => {
    const s = started();
    expect(openSquare(s, "ana", safeOf(s), GO - 1)).toEqual({ ok: false, error: "not_yet" });
    expect(toggleFlag(s, "ana", safeOf(s), GO - 1)).toEqual({ ok: false, error: "not_yet" });
  });
  it("só quem está na partida mexe, e só em casas que existem", () => {
    const s = started();
    expect(openSquare(s, "zeca", 0, GO)).toEqual({ ok: false, error: "not_in_room" });
    for (const at of [-1, 81, 1.5, Number.NaN, "3" as never, null as never]) expect(openSquare(s, "ana", at, GO)).toEqual({ ok: false, error: "bad_square" });
    expect(openSquare(lobby(["ana"]), "ana", 0, GO)).toEqual({ ok: false, error: "not_playing" });
  });
});

describe("cavar", () => {
  it("uma casa vazia abre tudo o que está ligado a ela, até os números", () => {
    // A wall of mines on column 4: opening the left corner clears only the left side.
    const wall = Array.from({ length: 9 }, (_, r) => r * 9 + 4);
    const s = must(openSquare(custom(wall), "ana", 0, GO));
    const open = of(s, "ana").open;
    expect(open.every((o, i) => o === i % 9 < 4)).toBe(true);
    expect(toView(s, "ana").squares.slice(0, 9)).toBe("0002?????");
  });
  it("mina: fica preso 5 segundos, mas não perde o que abriu", () => {
    const s = started();
    const mine = mineOf(s);
    const hit = must(openSquare(s, "ana", mine, GO));
    expect(of(hit, "ana")).toMatchObject({ booms: 1, stuckUntil: GO + TIMING.STUCK_MS });
    expect(hit.events).toEqual([{ t: "boom", p: "ana" }]);
    expect(of(hit, "ana").open.filter(Boolean)).toHaveLength(of(s, "ana").open.filter(Boolean).length + 1);
    const safe = safeOf(hit);
    expect(openSquare(hit, "ana", safe, GO + TIMING.STUCK_MS - 1)).toEqual({ ok: false, error: "stuck" });
    expect(toggleFlag(hit, "ana", safe, GO + 1)).toEqual({ ok: false, error: "stuck" });
    expect(openSquare(hit, "bia", safe, GO + 1).ok).toBe(true);
    expect(openSquare(hit, "ana", safe, GO + TIMING.STUCK_MS).ok).toBe(true);
  });
  it("cavar de novo o que já está aberto não muda nada (nem manda mensagem)", () => {
    const s = started();
    const open = of(s, "ana").open.findIndex(Boolean);
    const r = openSquare(s, "ana", open, GO);
    expect(r.ok && r.state).toBe(s);
  });
  it("passar da metade é anunciado uma vez só", () => {
    let s = started();
    let halves = 0;
    while (s.phase === "playing") {
      s = must(openSquare(s, "ana", safeOf(s), GO));
      halves += s.events.filter((e) => e.t === "half").length;
    }
    expect(halves).toBe(1);
  });
});

describe("bandeiras", () => {
  it("põe, tira, e protege a casa do clique", () => {
    const s = started();
    const mine = mineOf(s);
    const flagged = must(toggleFlag(s, "ana", mine, GO));
    expect(of(flagged, "ana").flags).toEqual([mine]);
    const dug = openSquare(flagged, "ana", mine, GO);
    expect(dug.ok && dug.state).toBe(flagged);
    expect(of(must(toggleFlag(flagged, "ana", mine, GO)), "ana").flags).toEqual([]);
  });
  it("não dá pra marcar o que já está aberto, e a bandeira errada sai quando a casa abre", () => {
    const s = started();
    const open = of(s, "ana").open.findIndex(Boolean);
    const same = toggleFlag(s, "ana", open, GO);
    expect(same.ok && same.state).toBe(s);
    const wall = Array.from({ length: 9 }, (_, r) => r * 9 + 4);
    const wrong = must(toggleFlag(custom(wall), "ana", 2, GO));
    expect(of(must(openSquare(wrong, "ana", 0, GO)), "ana").flags).toEqual([]);
  });
});

describe("abrir em volta de um número", () => {
  // Mines on 0 and 2: square 10 says "2"; 1, 9, 11, 18, 19 and 20 are safe.
  const base = () => must(openSquare(custom([0, 2, 80]), "ana", 10, GO));
  it("só com todas as bandeiras no lugar", () => {
    const s = base();
    expect(toView(s, "ana").squares[10]).toBe("2");
    const nothing = openAround(s, "ana", 10, GO);
    expect(nothing.ok && nothing.state).toBe(s);
    const one = must(toggleFlag(s, "ana", 0, GO));
    const still = openAround(one, "ana", 10, GO);
    expect(still.ok && still.state).toBe(one);
    const done = must(openAround(must(toggleFlag(one, "ana", 2, GO)), "ana", 10, GO));
    expect([1, 9, 11, 18, 19, 20].every((i) => of(done, "ana").open[i])).toBe(true);
    expect(of(done, "ana").booms).toBe(0);
  });
  it("bandeira errada explode", () => {
    const s = must(toggleFlag(must(toggleFlag(base(), "ana", 0, GO)), "ana", 1, GO));
    const r = must(openAround(s, "ana", 10, GO));
    expect(of(r, "ana")).toMatchObject({ booms: 1, stuckUntil: GO + TIMING.STUCK_MS });
  });
  it("mina em que já se pisou conta como marcada", () => {
    let s = must(openSquare(base(), "ana", 0, GO));
    s = must(toggleFlag(s, "ana", 2, GO + TIMING.STUCK_MS));
    expect(of(must(openAround(s, "ana", 10, GO + TIMING.STUCK_MS)), "ana").open[1]).toBe(true);
  });
  it("numa casa fechada ou numa mina não faz nada", () => {
    const s = must(openSquare(base(), "ana", 0, GO));
    for (const at of [0, 30]) {
      const r = openAround(s, "ana", at, GO + TIMING.STUCK_MS);
      expect(r.ok && r.state).toBe(s);
    }
  });
});

describe("o fim", () => {
  const clear = (s: MinasState, id: string, now: number) => {
    while (s.phase === "playing") s = must(openSquare(s, id, safeOf(s, id), now));
    return s;
  };
  it("quem abre tudo vence, com o tempo e as minas de verdade na tela de todo mundo", () => {
    const s = clear(must(toggleFlag(started(["ana", "bia", "caio"]), "bia", 0, GO)), "ana", GO + 42_000);
    expect([s.phase, s.winnerId, s.tookMs]).toEqual(["game_over", "ana", 42_000]);
    expect(s.standings![0]).toMatchObject({ playerId: "ana", percent: 100, booms: 0 });
    expect(s.events.at(-1)).toEqual({ t: "end", p: "ana" });
    const bia = toView(s, "bia").squares;
    expect([...bia].filter((c, i) => s.mines[i] && c !== "m" && c !== "f")).toEqual([]);
    expect(bia[0]).toBe(s.mines[0] ? "f" : "w");
  });
  it("a classificação: vencedor, depois quem abriu mais, depois quem pisou em menos minas", () => {
    let s = started(["ana", "bia", "caio", "duda"], "large", 3);
    s = must(openSquare(s, "bia", mineOf(s, "bia"), GO));
    for (let i = 0; i < 12; i++) s = must(openSquare(s, "duda", safeOf(s, "duda"), GO));
    s = clear(s, "caio", GO + 1000);
    expect(s.standings!.map((x) => x.playerId)).toEqual(["caio", "duda", "ana", "bia"]);
  });
  it("o tempo máximo dá a vitória a quem está na frente", () => {
    const s = must(openSquare(started(), "bia", safeOf(started(), "bia"), GO));
    const end = must(timeUp(s, GO + TIMING.LIMIT_MS));
    expect([end.winnerId, end.tookMs]).toEqual(["bia", TIMING.LIMIT_MS]);
    expect(timeUp(end, GO)).toEqual({ ok: false, error: "not_playing" });
  });
  it("de volta à sala: campo e lugares ficam, quem saiu perde a vaga", () => {
    const end = clear(started(["ana", "bia", "caio"], "medium"), "ana", GO);
    const s = returnToLobby({ ...end, hostId: "ana", players: end.players.map((p) => (p.id === "ana" ? { ...p, connected: false } : p)) });
    expect([s.phase, s.field, s.hostId, s.gameNumber]).toEqual(["lobby", "medium", "bia", 1]);
    expect(s.players.map((p) => [p.id, p.open.length, p.booms])).toEqual([["bia", 0, 0], ["caio", 0, 0]]);
  });
});

describe("o que cada um vê", () => {
  it("minhas casas, sem dizer onde estão as minas nem o que os outros abriram", () => {
    let s = started();
    s = must(openSquare(s, "bia", mineOf(s, "bia"), GO));
    const ana = toView(s, "ana");
    const text = JSON.stringify(ana);
    expect(text).not.toMatch(/"(mines|open|flags)"/);
    expect(ana.squares).toMatch(/^[0-8?]{81}$/);
    expect([...ana.squares].filter((c) => c !== "?")).toHaveLength(of(s, "ana").open.filter(Boolean).length);
    expect(ana.players[1]).toMatchObject({ id: "bia", booms: 1 });
    expect(toView(s, null).squares).toBe("");
    expect(toView(s, "zeca").squares).toBe("");
    expect(toView(s, "bia").squares).toContain("x");
  });
  it("minas que faltam: só com as MINHAS bandeiras", () => {
    let s = started();
    const total = FIELDS.small.mines;
    s = must(toggleFlag(s, "ana", mineOf(s), GO));
    s = must(openSquare(s, "ana", s.mines.findIndex((m, i) => m && !of(s, "ana").flags.includes(i)), GO));
    expect([toView(s, "ana").minesLeft, toView(s, "bia").minesLeft, toView(s, null).minesLeft]).toEqual([total - 2, total, total]);
  });
  it("quem assiste vê o campo do vencedor no fim", () => {
    let s = started();
    while (s.phase === "playing") s = must(openSquare(s, "ana", safeOf(s), GO));
    expect(toView(s, null).squares).toBe(toView(s, "ana").squares);
  });
  it("a mensagem é leve mesmo na Fazenda cheia de gente", () => {
    const s = started(["ana", "bia", "caio", "duda", "eva", "fred"], "large");
    expect(JSON.stringify(toView(s, "ana")).length).toBeLessThan(1500);
  });
});

describe("a casa do bot", () => {
  it("abre ao lado do que já abriu; no escorregão, pisa numa mina", () => {
    const s = must(startGame(must(addBotSeat(lobby(["ana"]), "hard", MAX_PLAYERS, ["Robô"], newPlayer) as MinasResult), mulberry32(4), T0));
    const rng = mulberry32(1);
    for (let i = 0; i < 50; i++) {
      const safe = botSquare(s, "bot:1", false, rng)!;
      expect([s.mines[safe], around("small", safe).some((n) => of(s, "bot:1").open[n])]).toEqual([false, true]);
      expect(s.mines[botSquare(s, "bot:1", true, rng)!]).toBe(true);
    }
  });
});
