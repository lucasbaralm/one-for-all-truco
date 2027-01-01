import { describe, expect, it } from "vitest";
import { FACES } from "@/lib/memoria/decks";
import { PAIR_CHOICES, createLobby, flip, joinLobby, settle, startGame, toView } from "@/lib/memoria/engine";
import type { MemoriaState, Result } from "@/lib/memoria/engine";
import { AZULEJOS, azulejoName } from "./azulejos";
import { MAX_RATIO, boardLayout, neighbor } from "./layout";
import { statusOf } from "./status";

describe("azulejos", () => {
  it("são 24, todos diferentes no desenho e no nome", () => {
    expect(AZULEJOS).toHaveLength(FACES);
    expect(new Set(AZULEJOS.map((a) => JSON.stringify(a))).size).toBe(FACES);
    expect(new Set(AZULEJOS.map(azulejoName)).size).toBe(FACES);
  });
});

describe("a mesa em cada tela", () => {
  // About what is left for the cards at each viewport, with 6 people.
  const SPACES = { "1536x730": [1230, 600], "1366x633": [1090, 505], "960x945": [928, 730], "412x780": [380, 580], "360x650": [328, 450] } as const;
  it("linhas completas, nada passa do espaço, e a carta tem proporção de carta", () => {
    for (const [w, h] of Object.values(SPACES)) {
      for (const pairs of PAIR_CHOICES) {
        const l = boardLayout(pairs * 2, w, h);
        expect(l.cols * l.rows).toBe(pairs * 2);
        expect(l.cols * l.cardW + (l.cols - 1) * l.gap).toBeLessThanOrEqual(w);
        expect(l.rows * l.cardH + (l.rows - 1) * l.gap).toBeLessThanOrEqual(h);
        expect(l.cardH).toBeGreaterThanOrEqual(l.cardW);
        expect(l.cardH).toBeLessThanOrEqual(l.cardW * MAX_RATIO);
      }
    }
  });
  it("48 cartas ainda dão pra tocar no celular, e enchem o computador", () => {
    expect(boardLayout(48, 328, 450).cardW).toBeGreaterThanOrEqual(40);
    expect(boardLayout(48, 1090, 505).cardW).toBeGreaterThanOrEqual(75);
    expect(boardLayout(16, 380, 580)).toMatchObject({ cols: 4, rows: 4 });
  });
  it("sem espaço nenhum não quebra", () => expect(boardLayout(16, 0, 0)).toMatchObject({ cardW: 0, cardH: 0 }));
  it("as setas andam pela mesa e param na borda", () => {
    expect(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Enter"].map((k) => neighbor(5, k, 4, 16))).toEqual([4, 6, 1, 9, 5]);
    expect(["ArrowLeft", "ArrowUp"].map((k) => neighbor(0, k, 4, 16))).toEqual([0, 0]);
    expect(["ArrowRight", "ArrowDown"].map((k) => neighbor(15, k, 4, 16))).toEqual([15, 15]);
  });
});

describe("a linha de cima", () => {
  const ok = (r: Result): MemoriaState => {
    if (!r.ok) throw new Error(r.error);
    return r.state;
  };
  const ctx = { rng: () => 0, now: 0 };
  const lobby = ["Ana", "Bia"].reduce((s, id) => ok(joinLobby(s, { id, name: id })), createLobby());
  const s0: MemoriaState = { ...ok(startGame({ ...lobby, pairs: 8 }, ctx)), board: Array.from({ length: 16 }, (_, i) => i % 8) };
  const says = (s: MemoriaState) => ["Ana", "Bia"].map((id) => statusOf(toView(s, id), id).text);
  it("diz a cada um o que fazer", () => {
    expect(says(s0)).toEqual(["Sua vez: vire uma carta", "Vez de Ana"]);
    const one = ok(flip(s0, "Ana", 0, ctx));
    expect(says(one)).toEqual(["Agora ache o par dela", "Vez de Ana"]);
    expect(says(ok(flip(one, "Ana", 8, ctx)))).toEqual(["Par! Jogue de novo", "Ana achou um par e joga de novo"]);
    const miss = ok(flip(one, "Ana", 1, ctx));
    expect(says(miss)).toEqual(["Não era o par. Guarde o lugar!", "Ana errou. Guarde o lugar!"]);
    expect(says(ok(settle(miss, 0)))).toEqual(["Vez de Bia", "Sua vez: vire uma carta"]);
    let end = s0;
    for (let i = 0; i < 7; i++) end = ok(settle(ok(flip(ok(flip(end, "Ana", i, ctx)), "Ana", i + 8, ctx)), 0));
    end = ok(flip(ok(flip(end, "Ana", 7, ctx)), "Ana", 15, ctx));
    expect(says(end)).toEqual(["Você achou o último par!", "Ana achou o último par"]);
    expect(says(ok(settle(end, 0)))).toEqual(["Você venceu!", "Ana venceu!"]);
  });
});
