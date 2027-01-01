import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type InkOp, MAX_NUMBERS_PER_OP, PAPER_H, PAPER_W, parseInkOp } from "@/lib/rabisco/ink";
import { Outbox, Pen, SEND_EVERY_MS } from "./pen";
import { Sketch } from "./sketch";

const recorder = () => {
  const ops: InkOp[] = [];
  return { ops, put: (op: InkOp) => void ops.push(op) };
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("a caneta", () => {
  it("um toque é um ponto; pontos colados não contam, a não ser o último", () => {
    const { ops, put } = recorder();
    const pen = new Pen(put);
    pen.down(10.4, 10.6, 3, 1);
    pen.move([[11, 11], [12, 11]]);
    pen.up();
    expect(ops).toEqual([{ k: "down", c: 3, s: 1, p: [10, 11] }, { k: "move", p: [12, 11] }]);
    pen.move([[90, 90]]);
    expect(ops).toHaveLength(2);
  });
  it("sair do papel levanta a caneta, e voltar começa outro traço", () => {
    const { ops, put } = recorder();
    const pen = new Pen(put);
    pen.down(10, 10, 1, 0);
    pen.move([[-20, 10], [-20, 400], [-5, 500]]);
    pen.move([[30, 500], [40, 500]]);
    pen.up();
    expect(ops).toEqual([
      { k: "down", c: 1, s: 0, p: [10, 10] },
      { k: "move", p: [0, 10] },
      { k: "down", c: 1, s: 0, p: [30, 500] },
      { k: "move", p: [40, 500] },
    ]);
  });
  it("tudo o que ela faz é aceito pelo servidor", () => {
    const { ops, put } = recorder();
    const pen = new Pen(put);
    pen.down(-3, PAPER_H + 9, 0, 3);
    for (let i = 0; i < 200; i++) pen.move([[Math.sin(i) * PAPER_W * 1.2, Math.cos(i * 1.7) * PAPER_H * 1.2]]);
    pen.up();
    for (const op of ops) expect(parseInkOp(op)).toEqual(op);
  });
});

describe("o envio", () => {
  it("junta os movimentos de alguns milésimos e mantém a ordem", () => {
    const { ops, put } = recorder();
    const box = new Outbox(put);
    box.push({ k: "down", c: 1, s: 0, p: [1, 1] });
    box.push({ k: "move", p: [2, 2] });
    box.push({ k: "move", p: [3, 3] });
    expect(ops).toHaveLength(1);
    vi.advanceTimersByTime(SEND_EVERY_MS);
    expect(ops[1]).toEqual({ k: "move", p: [2, 2, 3, 3] });
    box.push({ k: "move", p: [4, 4] });
    box.push({ k: "undo" });
    expect(ops.slice(2)).toEqual([{ k: "move", p: [4, 4] }, { k: "undo" }]);
  });
  it("divide o que passa do limite de uma mensagem", () => {
    const { ops, put } = recorder();
    const box = new Outbox(put);
    box.push({ k: "move", p: Array.from({ length: MAX_NUMBERS_PER_OP + 2 }, () => 1) });
    box.flush();
    expect(ops.map((o) => (o.k === "move" ? o.p.length : 0))).toEqual([MAX_NUMBERS_PER_OP, 2]);
  });
});

describe("o desenho na tela", () => {
  const sketch = () => {
    const sent: [number, InkOp][] = [];
    const s = new Sketch();
    s.connect((turn, op) => sent.push([turn, op]));
    s.receive({ type: "canvas", turn: 2, shapes: [] } as { type: string });
    return { s, sent };
  };
  it("mostra na hora e envia com o número do desenho; o que não muda nada não é enviado", () => {
    const { s, sent } = sketch();
    expect(s.draw({ k: "undo" })).toBe(false);
    s.pen.down(5, 5, 1, 1);
    s.pen.move([[50, 50]]);
    expect(s.shapes).toEqual([{ t: "line", c: 1, s: 1, p: [5, 5, 50, 50] }]);
    s.release();
    expect(sent).toEqual([[2, { k: "down", c: 1, s: 1, p: [5, 5] }], [2, { k: "move", p: [50, 50] }]]);
  });
  it("aplica o que chega dos outros, menos o de outro desenho", () => {
    const { s, sent } = sketch();
    s.receive({ type: "ink", turn: 2, op: { k: "down", c: 1, s: 1, p: [5, 5] } } as { type: string });
    s.receive({ type: "ink", turn: 1, op: { k: "down", c: 1, s: 1, p: [9, 9] } } as { type: string });
    expect([s.shapes.length, sent.length]).toEqual([1, 0]);
  });
  it("um desenho novo larga o traço que estava no meio", () => {
    const { s, sent } = sketch();
    s.pen.down(5, 5, 1, 1);
    s.pen.move([[50, 50]]);
    s.receive({ type: "canvas", turn: 3, shapes: [] } as { type: string });
    s.pen.move([[90, 90]]);
    s.release();
    vi.advanceTimersByTime(1000);
    expect([s.shapes, sent.length]).toEqual([[], 1]);
  });
});
