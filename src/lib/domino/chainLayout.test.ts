import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { ChainTileInput, MAX_ROW, MIN_ROW, Rect, layoutChain, layoutUnits } from "./chainLayout";

// The snake of tiles on the table: tiles never overlap, always stay inside the box, consecutive
// tiles touch, and the line grows both ways from the first tile. `ensure` instead of `expect` in
// the hot loops (thousands of layouts).

function ensure(cond: boolean, msg: () => string) {
  if (!cond) throw new Error(msg());
}

const EPS = 1e-7;

const overlaps = (a: Rect, b: Rect) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > EPS && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > EPS;

/** Share a piece of border (not just a corner): the two tiles are physically connected. */
function touches(a: Rect, b: Rect): boolean {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  const vertical = (Math.abs(a.x + a.w - b.x) < EPS || Math.abs(b.x + b.w - a.x) < EPS) && oy > EPS;
  const horizontal = (Math.abs(a.y + a.h - b.y) < EPS || Math.abs(b.y + b.h - a.y) < EPS) && ox > EPS;
  return vertical || horizontal;
}

/** A random but consistent line of `n` tiles (each double is a tile with the same number on both sides). */
function randomChain(n: number, rng: () => number, doubleRate = 0.25): ChainTileInput[] {
  const out: ChainTileInput[] = [];
  let open = Math.floor(rng() * 7);
  for (let i = 0; i < n; i++) {
    const dbl = rng() < doubleRate;
    const next = dbl ? open : Math.floor(rng() * 7);
    out.push({ left: open, right: next });
    open = next;
  }
  return out;
}

const ASPECTS = [0.3, 0.45, 0.6, 0.8, 0.95, 1, 1.25, 1.6, 2, 2.6, 3.4, 4.5, 6];

describe("layoutUnits (em unidades, linha de largura fixa)", () => {
  it("a primeira pedra fica na origem; deitada, ou em pé se for carroça", () => {
    expect(layoutUnits([{ left: 3, right: 5 }], 0, 10)[0]).toMatchObject({ x: -1, y: -0.5, w: 2, h: 1, vertical: false, first: 3, second: 5 });
    expect(layoutUnits([{ left: 6, right: 6 }], 0, 10)[0]).toMatchObject({ x: -0.5, y: -1, w: 1, h: 2, vertical: true, cross: true });
  });

  it("carroça no meio da fileira vai atravessada; a fileira cresce dos dois lados da primeira pedra", () => {
    // 2|6 6|6 6|3 with the first tile (6|6) in the middle
    const t = layoutUnits(
      [
        { left: 2, right: 6 },
        { left: 6, right: 6 },
        { left: 6, right: 3 },
      ],
      1,
      20
    );
    expect(t[1]).toMatchObject({ x: -0.5, w: 1, h: 2, cross: true });
    expect(t[0]).toMatchObject({ x: -2.5, w: 2, h: 1, first: 2, second: 6 }); // left arm: 6 touches the double
    expect(t[2]).toMatchObject({ x: 0.5, w: 2, h: 1, first: 6, second: 3 });
  });

  it("chegando na borda a pedra vira (fica em pé) e a fileira seguinte volta no sentido contrário; o braço direito desce e o esquerdo sobe", () => {
    const chain = randomChain(20, mulberry32(3), 0);
    const t = layoutUnits(chain, 10, 10);
    const right = t.filter((x) => x.index > 10);
    const left = t.filter((x) => x.index < 10);
    expect(right.some((x) => x.out === "D")).toBe(true);
    expect(right.some((x) => x.out === "L")).toBe(true); // came back
    expect(left.some((x) => x.out === "U")).toBe(true);
    for (const x of right) expect(x.y).toBeGreaterThanOrEqual(-1);
    for (const x of left) expect(x.y + x.h).toBeLessThanOrEqual(1);
    for (const x of t) {
      expect(x.x).toBeGreaterThanOrEqual(-5 - EPS);
      expect(x.x + x.w).toBeLessThanOrEqual(5 + EPS);
    }
  });

  it("os números se encostam: a metade que toca a pedra anterior mostra o mesmo número dela", () => {
    const rng = mulberry32(11);
    for (let k = 0; k < 200; k++) {
      const chain = randomChain(1 + Math.floor(rng() * 28), rng);
      const start = Math.floor(rng() * chain.length);
      const W = MIN_ROW + Math.floor(rng() * 20);
      for (const t of layoutUnits(chain, start, W)) {
        const p = chain[t.index];
        ensure(new Set([t.first, t.second]).size === new Set([p.left, p.right]).size, () => "números trocados");
        ensure([t.first, t.second].sort().join() === [p.left, p.right].sort().join(), () => `pedra ${t.index} desenhada com outros números`);
      }
    }
  });

  it("estável: acrescentar uma pedra numa ponta não mexe nas outras (com a mesma largura de fileira)", () => {
    const rng = mulberry32(5);
    for (let k = 0; k < 100; k++) {
      const chain = randomChain(2 + Math.floor(rng() * 25), rng);
      const start = Math.floor(rng() * (chain.length - 1));
      const W = MIN_ROW + Math.floor(rng() * 16);
      const before = layoutUnits(chain.slice(0, -1), start, W);
      const after = layoutUnits(chain, start, W);
      for (const t of before) {
        const same = after.find((x) => x.index === t.index)!;
        ensure(same.x === t.x && same.y === t.y && same.w === t.w && same.h === t.h, () => `pedra ${t.index} mudou de lugar`);
      }
    }
  });
});

describe("layoutChain: qualquer linha de até 28 pedras, em qualquer formato de mesa", () => {
  it("nenhuma pedra sobrepõe outra, todas ficam dentro da caixa e cada uma encosta na seguinte", () => {
    const rng = mulberry32(2024);
    let layouts = 0;
    for (let n = 1; n <= 28; n++) {
      for (const aspect of ASPECTS) {
        for (let rep = 0; rep < 6; rep++) {
          const chain = randomChain(n, rng, rep % 3 === 0 ? 0.5 : 0.2);
          // starts all over: in the middle, at the left end, at the right end
          const start = rep === 1 ? 0 : rep === 2 ? n - 1 : Math.floor(rng() * n);
          const l = layoutChain(chain, start, aspect);
          layouts++;
          ensure(l.tiles.length === n, () => `n=${n}: ${l.tiles.length} pedras desenhadas`);
          for (const t of l.tiles) {
            ensure(t.x >= -EPS && t.y >= -EPS && t.x + t.w <= 1 + EPS && t.y + t.h <= 1 + EPS, () => `n=${n} aspect=${aspect}: pedra ${t.index} fora da caixa ${JSON.stringify(t)}`);
            ensure(t.w > 0 && t.h > 0, () => "pedra sem tamanho");
          }
          for (let i = 0; i < n; i++)
            for (let j = i + 1; j < n; j++) ensure(!overlaps(l.tiles[i], l.tiles[j]), () => `n=${n} aspect=${aspect} start=${start}: pedras ${i} e ${j} se sobrepõem`);
          for (let i = 0; i + 1 < n; i++) ensure(touches(l.tiles[i], l.tiles[i + 1]), () => `n=${n} aspect=${aspect} start=${start}: pedras ${i} e ${i + 1} não se encostam`);
          // the proportions of a real tile: 2 x 1 on screen (the box is `aspect` times wider than tall)
          for (const t of l.tiles) {
            const long = Math.max(t.w * aspect, t.h);
            const short = Math.min(t.w * aspect, t.h);
            ensure(Math.abs(long / short - 2) < 1e-6, () => "pedra deformada");
          }
          ensure(l.ends !== null, () => "sem pontas");
          for (const e of [l.ends!.left, l.ends!.right]) ensure(e.x >= -EPS && e.y >= -EPS && e.x + e.w <= 1 + EPS && e.y + e.h <= 1 + EPS, () => "ponta fora da caixa");
        }
      }
    }
    expect(layouts).toBe(28 * ASPECTS.length * 6);
  });

  it("as duas pontas marcam a metade aberta das pedras das pontas", () => {
    const l = layoutChain([{ left: 3, right: 5 }], 0, 2);
    const [t] = l.tiles;
    expect(l.ends!.left.x).toBeCloseTo(t.x);
    expect(l.ends!.left.w).toBeCloseTo(t.w / 2);
    expect(l.ends!.right.x).toBeCloseTo(t.x + t.w / 2);
    const two = layoutChain(
      [
        { left: 1, right: 3 },
        { left: 3, right: 5 },
      ],
      1,
      2
    );
    expect(two.ends!.left.x).toBeCloseTo(two.tiles[0].x);
    expect(two.ends!.right.x + two.ends!.right.w).toBeCloseTo(two.tiles[1].x + two.tiles[1].w);
  });

  it("mesa larga: a linha fica numa fileira só enquanto cabe; mesa estreita (celular em pé): vira cobra com várias fileiras", () => {
    const chain = randomChain(8, mulberry32(9), 0);
    const wide = layoutChain(chain, 4, 4);
    expect(new Set(wide.tiles.map((t) => t.y.toFixed(4))).size).toBe(1);
    const tall = layoutChain(randomChain(20, mulberry32(9), 0.2), 10, 0.6);
    expect(new Set(tall.tiles.filter((t) => !t.vertical).map((t) => t.y.toFixed(3))).size).toBeGreaterThan(2);
  });

  it("poucas pedras não ficam gigantes (tamanho máximo); linha vazia não desenha nada", () => {
    const one = layoutChain([{ left: 6, right: 6 }], 0, 2, { maxUnit: 0.12 });
    expect(one.unit).toBeLessThanOrEqual(0.12 + EPS);
    expect(layoutChain([], 0, 2)).toMatchObject({ tiles: [], ends: null });
  });

  it("a busca da largura da fileira fica dentro dos limites e aspecto inválido não quebra", () => {
    const l = layoutChain(randomChain(28, mulberry32(1)), 14, Number.NaN);
    expect(l.width).toBeGreaterThanOrEqual(MIN_ROW);
    expect(l.width).toBeLessThanOrEqual(MAX_ROW);
    expect(l.tiles).toHaveLength(28);
  });
});
