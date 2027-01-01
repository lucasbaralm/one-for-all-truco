import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/testing/clock";
import { EDGE, ROOM, dragAim, firstAim, guideOf, holdOnTable, layoutFor, sizeOf, speedOf, tapAim, toPicture, toTable } from "./aim";
import { type SinucaEvent, type SinucaState, TIMING, createLobby, newPlayer, shoot as play, startGame } from "./engine";
import { SINUCA_ERROR_LABEL, bannerOf, headlineOf, momentOf, myChips, resultLabel, sinucaLines, standingLine } from "./feed";
import { lengthOf, sceneAt, shoot } from "./film";
import { BALL_R, MAX_SPEED, MIN_SPEED, type Table, playShot, rack } from "./physics";
import { parseSetup, setupMessages } from "./setup";

const put = (balls: Record<number, [number, number]>): Table => Array.from({ length: 16 }, (_, i) => (balls[i] ? { x: balls[i][0], y: balls[i][1] } : null));

describe("sinuca: a mesa na tela", () => {
  it("deitada ou em pé, ir e voltar dá no mesmo ponto, sem espelhar", () => {
    for (const standing of [false, true]) {
      const { w, h } = sizeOf(standing);
      for (const p of [{ x: 0, y: 0 }, { x: 1000, y: 500 }, { x: 210, y: 77 }]) {
        const q = toPicture(p, standing);
        expect(q.x >= EDGE && q.x <= w - EDGE && q.y >= EDGE && q.y <= h - EDGE).toBe(true);
        const back = toTable(q, standing);
        expect(back.x).toBeCloseTo(p.x);
        expect(back.y).toBeCloseTo(p.y);
      }
      const [o, a, b] = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }].map((p) => toPicture(p, standing));
      expect((a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)).toBeCloseTo(1);
    }
    // standing: the break goes up
    expect(toPicture({ x: 900, y: 250 }, true).y).toBeLessThan(toPicture({ x: 200, y: 250 }, true).y);
  });

  it("escolhe a arrumação com a maior mesa e nunca passa do palco", () => {
    const sizes: [number, number][] = [[1504, 600], [1334, 505], [928, 815], [380, 660], [328, 530], [900, 320]];
    for (const [w, h] of sizes) {
      const l = layoutFor(w, h);
      expect(l.width + ROOM.slider + ROOM.gap + (l.panels === "sides" ? 2 * (ROOM.panel + ROOM.gap) : 0)).toBeLessThanOrEqual(w);
      expect(l.height + (l.panels === "top" ? ROOM.top + ROOM.gap : 0)).toBeLessThanOrEqual(h);
    }
    expect(layoutFor(1504, 600)).toMatchObject({ panels: "sides", standing: false });
    expect(layoutFor(928, 815)).toMatchObject({ panels: "top", standing: false });
    expect(layoutFor(328, 530)).toMatchObject({ panels: "top", standing: true });
  });

  it("arrastar gira a mira pelo ângulo do dedo; perto da branca gira menos; tocar aponta", () => {
    const cue = { x: 0, y: 0 };
    const right = dragAim(cue, { at: { x: 200, y: 0 }, aim: { x: 0, y: 1 } }, { x: 0, y: 200 });
    expect([right.x, right.y].map((n) => Math.round(n * 1000) / 1000 + 0)).toEqual([-1, 0]);
    const near = dragAim(cue, { at: { x: 20, y: 0 }, aim: { x: 1, y: 0 } }, { x: 0, y: 20 });
    expect(Math.atan2(near.y, near.x)).toBeCloseTo((Math.PI / 2) * (20 / 70));
    expect(tapAim({ x: 10, y: 10 }, { x: 10, y: 60 })).toEqual({ x: 0, y: 1 });
  });

  it("a linha da mira promete o que a física faz", () => {
    const table = put({ 0: [300, 250], 5: [600, 268], 7: [800, 268] });
    const g = guideOf(table, { x: 1, y: 0 });
    expect(g.ball).toBe(5);
    expect(Math.hypot(g.to.x - 600, g.to.y - 268)).toBeCloseTo(2 * BALL_R);
    let moved: { x: number; y: number } | null = null;
    playShot(table, { vx: 900, vy: 0 }, (t) => {
      if (!moved && Math.hypot(t[5]!.x - 600, t[5]!.y - 268) > 30) moved = { x: t[5]!.x - 600, y: t[5]!.y - 268 };
    });
    expect(moved!.y / moved!.x).toBeCloseTo(g.target!.y / g.target!.x, 2);
    const rail = guideOf(table, { x: 0, y: -1 });
    expect([rail.ball, rail.to, rail.after.y > 0]).toEqual([null, { x: 300, y: BALL_R }, true]);
  });

  it("a mira começa na bola minha mais perto que tem caminho", () => {
    const table = put({ 0: [300, 250], 9: [360, 250], 2: [500, 250], 3: [300, 480] });
    expect(firstAim(table, [2, 3])).toEqual({ x: 0, y: 1 });
    expect(firstAim(table, [2])).toEqual({ x: 1, y: 0 });
    expect(firstAim(table, [])).toEqual({ x: 1, y: 0 });
  });

  it("a força vai do toque de leve ao máximo, sempre crescendo", () => {
    expect(speedOf(0)).toBeGreaterThan(MIN_SPEED);
    expect(speedOf(1)).toBe(MAX_SPEED);
    for (let p = 0; p < 1; p += 0.1) expect(speedOf(p + 0.1)).toBeGreaterThan(speedOf(p));
    expect(holdOnTable({ x: 900, y: -40 }, true)).toEqual({ x: 250, y: BALL_R });
  });
});

describe("sinuca: o filme", () => {
  it("dura o que o servidor espera, começa e acaba nas mesas certas, sem pulos", () => {
    const from = rack(mulberry32(5));
    const shot = { vx: MAX_SPEED, vy: 12 };
    const film = shoot({ from, shot });
    const r = playShot(from, shot);
    expect(lengthOf(film)).toBe(TIMING.STROKE_MS + r.ms + TIMING.REST_MS);
    expect(sceneAt(film, r.table, 0).cue).not.toBeNull();
    expect(sceneAt(film, r.table, 0).balls.map((b) => b && [b.x, b.y])).toEqual(from.map((b) => b && [b.x, b.y]));
    const end = sceneAt(film, r.table, lengthOf(film));
    expect([end.cue, end.balls.map((b) => b && [b.x, b.y, b.roll])]).toEqual([null, r.table.map((b) => b && [b.x, b.y, 0])]);
    let before = sceneAt(film, r.table, 0);
    for (let t = 4; t <= lengthOf(film) + 4; t += 4) {
      const now = sceneAt(film, r.table, t);
      for (const [i, b] of now.balls.entries()) {
        const a = before.balls[i];
        if (a && b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan((MAX_SPEED * 4) / 1000 + 9);
        if (b) expect(Math.abs(b.roll)).toBeLessThanOrEqual((Math.PI * BALL_R) / 2 + 0.01);
      }
      before = now;
    }
    expect(film.knocks.length).toBeGreaterThan(5);
  });

  it("bola que cai some na caçapa, e a branca volta crescendo", () => {
    const from = put({ 0: [100, 100], 3: [600, 300] });
    const film = shoot({ from, shot: { vx: -500, vy: -500 } });
    expect(film.falls.map((f) => f.ball)).toEqual([0]);
    const final = put({ 0: [210, 250], 3: [600, 300] });
    const falling = sceneAt(film, final, TIMING.STROKE_MS + film.falls[0].ms + 80).balls[0]!;
    expect(falling.size).toBeLessThan(1);
    expect(sceneAt(film, put({ 3: [600, 300] }), TIMING.STROKE_MS + film.falls[0].ms + 200).balls[0]).toBeNull();
    const back = sceneAt(film, final, TIMING.STROKE_MS + film.ms + 300).balls[0]!;
    expect([back.x, back.size > 0 && back.size < 1]).toEqual([210, true]);
  });
});

describe("sinuca: os textos", () => {
  const start = (n = 2): SinucaState => {
    const players = ["ana", "bia", "caio", "duda"].slice(0, n).map((id) => newPlayer({ id, name: id[0].toUpperCase() + id.slice(1), connected: true }));
    const r = startGame({ ...createLobby(), players }, () => 0, 0);
    if (!r.ok) throw new Error(r.error);
    return r.state;
  };
  const says = (events: SinucaEvent[], me: string | null, n = 2, over: Partial<SinucaState> = {}) => sinucaLines({ ...start(n), ...over, events }, me).map((l) => l.text);

  it("cada acontecimento vira uma linha, do ponto de vista de quem lê", () => {
    expect(says([{ t: "start", p: "ana" }], "ana")).toEqual(["🎱 Você abre o jogo"]);
    expect(says([{ t: "pocket", p: "ana", balls: [3] }, { t: "pocket", p: "bia", balls: [9, 10, 11] }], "bia")).toEqual(["Ana matou a 3", "Você matou as bolas 9, 10 e 11"]);
    expect(says([{ t: "groups", p: "ana", group: "solids" }], "bia")).toEqual(["Ana: lisas. Você: listradas"]);
    expect(says([{ t: "groups", p: "bia", group: "solids" }], "caio", 4)).toEqual(["Bia e Duda: lisas. Você e Ana: listradas"]);
    expect(says([{ t: "foul", p: "ana", why: "scratch" }], "ana")).toEqual(["🟥 Falta sua: a branca caiu"]);
    expect(says([{ t: "pass", p: "ana" }, { t: "spot", p: "ana" }], null)).toEqual(["Ana não matou e passou a vez", "A 8 caiu na saída e voltou pra mesa"]);
    expect(says([{ t: "end", side: 0, why: "eight" }], "ana")).toEqual(["🏆 Você venceu: a 8 caiu"]);
    expect(says([{ t: "end", side: 1, why: "eight_early" }], "ana", 4)).toEqual(["🏆 Bia e Duda venceram: a 8 caiu antes da hora"]);
    expect(says([{ t: "end", side: null, why: "dry" }], "ana")).toEqual(["🏆 Empate: ninguém matava mais nada"]);
  });

  it("a linha do momento diz de quem é a vez e o que matar", () => {
    const s = start();
    expect(momentOf(s, "ana").text).toBe("Sua vez: abra o jogo!");
    expect(momentOf(s, "bia").text).toBe("Vez de Ana");
    const open = { ...s, broken: true, hand: null, table: put({ 0: [1, 1], 8: [2, 2] }) } as SinucaState;
    expect(momentOf(open, "ana").text).toContain("mesa aberta");
    expect(momentOf({ ...open, group: "stripes", table: put({ 9: [1, 1] }) }, "ana").text).toBe("Sua vez: mate as listradas");
    expect(momentOf({ ...open, group: "stripes" }, "ana").text).toBe("Sua vez: agora é a 8!");
    expect(momentOf({ ...open, hand: "anywhere" }, "ana").text).toContain("branca na mão");
    expect(momentOf({ ...start(4), hand: "anywhere" }, "caio").text).toBe("Vez de Ana, da sua dupla (branca na mão)");
  });

  it("os avisos em cima da mesa", () => {
    const s = start();
    expect(bannerOf({ ...s, events: [{ t: "foul", p: "bia", why: "wrong" }] }, "ana")).toEqual({ title: "Falta de Bia!", text: "bateu antes na bola errada", bad: true });
    expect(bannerOf({ ...s, group: "solids", events: [{ t: "groups", p: "ana", group: "solids" }] }, "bia")).toEqual({ title: "Listradas!", text: "Você fica com as listradas", bad: false });
    expect(bannerOf({ ...s, events: [{ t: "pass", p: "ana" }] }, "ana")).toBeNull();
  });

  it("o fim fala com a dupla inteira", () => {
    const over = (side: 0 | 1 | null, n: number): SinucaState => ({ ...start(n), phase: "game_over", winnerSide: side, events: [{ t: "end", side, why: side === null ? "dry" : "eight" }] });
    expect(headlineOf(over(0, 4), "caio")).toMatchObject({ tone: "win", title: "Vocês venceram!" });
    expect(headlineOf(over(0, 4), "bia")).toMatchObject({ tone: "lose", title: "Ana e Caio venceram" });
    expect(headlineOf(over(1, 2), null)).toMatchObject({ tone: "spectator", title: "Bia venceu" });
    expect(headlineOf(over(null, 2), "ana").title).toBe("Empate!");
    expect(momentOf(over(1, 2), "bia").text).toBe("Você venceu: a 8 caiu");
  });

  it("os números, com singular, e nenhum travessão em lugar nenhum", () => {
    const s = { playerId: "ana", name: "Ana", side: 0 as const, balls: 1, shots: 9, fouls: 1, best: 3 };
    expect([resultLabel(s), standingLine(s), myChips(s).length, myChips(undefined)]).toEqual(["1 bola", "9 tacadas · 3 seguidas · 1 falta", 4, []]);
    expect(Object.values(SINUCA_ERROR_LABEL).join(" ")).not.toMatch(/[–—]/);
  });

  it("o link contra bots: 1 ou 3, nunca 2", () => {
    expect(parseSetup({})).toBeUndefined();
    expect(["1", "2", "3", "9"].map((bots) => parseSetup({ bots, level: "hard" })!.bots)).toEqual([1, 3, 3, 3]);
    expect(setupMessages({ bots: 1, level: "easy" }).map((m) => m.type)).toEqual(["add_bot", "start"]);
  });

  it("uma tacada de verdade gera linhas que fazem sentido", () => {
    const s = start();
    const r = play(s, "ana", { no: 1, vx: 3300, vy: 0 }, 0);
    expect(r.ok && sinucaLines(r.state, null).length).toBeGreaterThan(0);
  });
});
