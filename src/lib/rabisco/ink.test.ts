import { describe, expect, it } from "vitest";
import { floodFill, hexToRgb } from "./fill";
import { COLOR_NAMES, INK_COLORS, InkOp, MAX_FILLS, MAX_NUMBERS, MAX_NUMBERS_PER_OP, MAX_SHAPES, PAPER_H, PAPER_W, Shape, applyInk, inkNumbers, parseInkOp, visibleShapes } from "./ink";

const down = (p = [1, 2]): InkOp => ({ k: "down", c: 1, s: 0, p });
const play = (...ops: InkOp[]) => ops.reduce<Shape[]>((s, op) => applyInk(s, op) ?? s, []);

describe("o que chega pela rede", () => {
  it("aceita só o que cabe no papel e nas cores, e joga fora campos a mais", () => {
    expect(parseInkOp({ k: "down", c: 17, s: 3, p: [0, 0, PAPER_W, PAPER_H], x: 1 })).toEqual({ k: "down", c: 17, s: 3, p: [0, 0, PAPER_W, PAPER_H] });
    expect(parseInkOp({ k: "fill", c: 0, x: 0, y: PAPER_H - 1 })).toEqual({ k: "fill", c: 0, x: 0, y: PAPER_H - 1 });
    expect(parseInkOp({ k: "undo", p: [1] })).toEqual({ k: "undo" });
    const bad = [
      null, 3, "down", {}, { k: "boom" }, { k: "down", c: 18, s: 0, p: [1, 1] }, { k: "down", c: 1, s: 4, p: [1, 1] }, { k: "down", c: 1, s: 0, p: [1] },
      { k: "down", c: 1, s: 0, p: [] }, { k: "move", p: [1.5, 2] }, { k: "move", p: [-1, 2] }, { k: "move", p: [1, PAPER_H + 1] }, { k: "move", p: "1,2" },
      { k: "move", p: Array.from({ length: MAX_NUMBERS_PER_OP + 2 }, () => 1) }, { k: "fill", c: 1, x: PAPER_W, y: 0 }, { k: "fill", x: 1, y: 1 },
    ];
    for (const op of bad) expect(parseInkOp(op)).toBeNull();
  });
  it("cada cor tem um nome", () => {
    expect(COLOR_NAMES).toHaveLength(INK_COLORS.length);
    expect(new Set(INK_COLORS).size).toBe(INK_COLORS.length);
  });
});

describe("o desenho", () => {
  it("o traço continua, o balde pinta e o desfazer tira o último", () => {
    const s = play(down([1, 2]), { k: "move", p: [3, 4] }, { k: "fill", c: 5, x: 9, y: 9 });
    expect(s).toEqual([{ t: "line", c: 1, s: 0, p: [1, 2, 3, 4] }, { t: "fill", c: 5, x: 9, y: 9 }]);
    expect(applyInk(s, { k: "undo" })).toEqual(s.slice(0, 1));
    expect(applyInk([], { k: "undo" })).toBeNull();
    expect(applyInk([], { k: "move", p: [1, 1] })).toBeNull();
    expect(applyInk(s, { k: "move", p: [1, 1] })).toBeNull();
  });
  it("limpar esconde tudo e dá pra desfazer", () => {
    const s = play(down(), down([5, 5]), { k: "clear" });
    expect(visibleShapes(s)).toEqual([]);
    expect(visibleShapes(applyInk(s, { k: "undo" })!)).toHaveLength(2);
    expect(applyInk(s, { k: "clear" })).toBeNull();
    expect(applyInk([], { k: "clear" })).toBeNull();
    // A second one drops what was before the first.
    const again = applyInk(applyInk(s, down([7, 7]))!, { k: "clear" })!;
    expect(again).toEqual([{ t: "line", c: 1, s: 0, p: [7, 7] }, { t: "clear" }]);
  });
  it("não muda a lista que recebeu", () => {
    const s = Object.freeze(play(down()).map((x) => Object.freeze(x))) as Shape[];
    expect(applyInk(s, { k: "move", p: [9, 9] })).toHaveLength(1);
    expect(s[0]).toEqual({ t: "line", c: 1, s: 0, p: [1, 2] });
  });
  it("tem limite de riscos e de pontos", () => {
    const many = Array.from({ length: MAX_SHAPES }, (): Shape => ({ t: "line", c: 1, s: 0, p: [1, 1] }));
    expect(applyInk(many, down())).toBeNull();
    expect(applyInk(many, { k: "fill", c: 1, x: 1, y: 1 })).toBeNull();
    const fills = Array.from({ length: MAX_FILLS }, (): Shape => ({ t: "fill", c: 1, x: 1, y: 1 }));
    expect(applyInk(fills, { k: "fill", c: 1, x: 1, y: 1 })).toBeNull();
    expect(applyInk(fills, down())).toHaveLength(MAX_FILLS + 1);
    const long: Shape[] = [{ t: "line", c: 1, s: 0, p: Array.from({ length: MAX_NUMBERS }, () => 1) }];
    expect(inkNumbers(long)).toBe(MAX_NUMBERS);
    expect(applyInk(long, { k: "move", p: [1, 1] })).toBeNull();
    expect(applyInk(long, { k: "undo" })).toEqual([]);
  });
});

describe("o balde", () => {
  const W = 8;
  const H = 6;
  const paper = () => new Uint8ClampedArray(W * H * 4).fill(255);
  const dot = (d: Uint8ClampedArray, x: number, y: number, rgb = [0, 0, 0]) => d.set([...rgb, 255], (y * W + x) * 4);
  const at = (d: Uint8ClampedArray, x: number, y: number) => [...d.slice((y * W + x) * 4, (y * W + x) * 4 + 3)];
  const red = hexToRgb("#ff0000");

  it("pinta até a borda e não vaza pro outro lado", () => {
    const d = paper();
    for (let y = 0; y < H; y++) dot(d, 3, y);
    expect(floodFill(d, W, H, 0, 0, red)).toBe(true);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) expect(at(d, x, y)).toEqual(x < 3 ? red : x === 3 ? [0, 0, 0] : [255, 255, 255]);
  });
  it("contorna cantos (área em forma de U)", () => {
    const d = paper();
    for (let y = 0; y < H - 1; y++) dot(d, 4, y);
    floodFill(d, W, H, 0, 0, red);
    expect(at(d, 7, 0)).toEqual(red);
  });
  it("come a borda clarinha do traço, mas não o traço", () => {
    const d = paper();
    for (let y = 0; y < H; y++) {
      dot(d, 2, y, [230, 230, 230]);
      dot(d, 3, y);
    }
    floodFill(d, W, H, 0, 0, red);
    expect([at(d, 2, 1), at(d, 3, 1)]).toEqual([red, [0, 0, 0]]);
  });
  it("não faz nada fora do papel nem quando a cor já é essa", () => {
    const d = paper();
    expect(floodFill(d, W, H, W, 0, red)).toBe(false);
    expect(floodFill(d, W, H, 0, 0, [255, 255, 255])).toBe(false);
  });
});
