// The drawing on this screen: keeps the list of shapes, paints it and, for whoever is drawing, sends the pen. It lives
// outside React because the pen moves far more often than the screen needs to be redrawn.
//
// Everybody paints on a canvas of the SAME size (the browser scales it to the screen): the bucket works on pixels, and with
// one size per screen a gap closed on one could be open on another and flood the whole paper. For the same reason a stroke
// is painted segment by segment, so it ends up equal however its points were split in messages.

import { floodFill, hexToRgb } from "@/lib/rabisco/fill";
import { INK_COLORS, INK_SIZES, type InkOp, PAPER_H, PAPER_W, type Shape, applyInk } from "@/lib/rabisco/ink";
import type { RabiscoServerMessage } from "@/lib/rabisco/protocol";
import { Outbox, Pen } from "./pen";

const SCALE = 1.5;
export const CANVAS_W = PAPER_W * SCALE;
export const CANVAS_H = PAPER_H * SCALE;
/** An undo repaints from a copy that is always some shapes behind (not from the first stroke). */
const BEHIND = 12;

type Ctx = CanvasRenderingContext2D;

function blank(ctx: Ctx) {
  ctx.fillStyle = INK_COLORS[0];
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
}

/** Paints a stroke from its point number `from` on. */
function paintLine(ctx: Ctx, shape: Extract<Shape, { t: "line" }>, from = 0) {
  const { p } = shape;
  ctx.strokeStyle = ctx.fillStyle = INK_COLORS[shape.c];
  ctx.lineWidth = INK_SIZES[shape.s] * SCALE;
  ctx.lineCap = "round";
  if (from === 0) {
    ctx.beginPath();
    ctx.arc(p[0] * SCALE, p[1] * SCALE, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = Math.max(2, from * 2); i < p.length; i += 2) {
    ctx.beginPath();
    ctx.moveTo(p[i - 2] * SCALE, p[i - 1] * SCALE);
    ctx.lineTo(p[i] * SCALE, p[i + 1] * SCALE);
    ctx.stroke();
  }
}

function paint(ctx: Ctx, shape: Shape) {
  if (shape.t === "clear") blank(ctx);
  else if (shape.t === "line") paintLine(ctx, shape);
  else {
    const image = ctx.getImageData(0, 0, CANVAS_W, CANVAS_H);
    if (floodFill(image.data, CANVAS_W, CANVAS_H, Math.floor(shape.x * SCALE), Math.floor(shape.y * SCALE), hexToRgb(INK_COLORS[shape.c]))) ctx.putImageData(image, 0, 0);
  }
}

export class Sketch {
  turn = 0;
  shapes: Shape[] = [];
  private ctx: Ctx | null = null;
  /** Copy of the paper with the first `count` shapes. */
  private copy: { ctx: Ctx; count: number } | null = null;
  private post: ((turn: number, op: InkOp) => void) | null = null;
  private readonly outbox = new Outbox((op) => this.post?.(this.turn, op));
  readonly pen = new Pen((op) => this.draw(op));

  /** Where the pen of whoever draws goes. */
  connect(post: (turn: number, op: InkOp) => void) {
    this.post = post;
  }

  /** The canvas on the screen (null = it is gone). */
  attach(canvas: HTMLCanvasElement | null) {
    this.ctx = canvas?.getContext("2d", { willReadFrequently: true }) ?? null;
    this.copy = null;
    if (!this.ctx) return;
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (ctx) {
      ctx.canvas.width = CANVAS_W;
      ctx.canvas.height = CANVAS_H;
      blank(ctx);
      this.copy = { ctx, count: 0 };
    }
    this.repaint();
  }

  /** What the server sends about the drawing. */
  receive(message: { type: string }) {
    const m = message as RabiscoServerMessage;
    if (m.type === "canvas") {
      this.lift();
      this.turn = m.turn;
      this.shapes = m.shapes;
      this.restart();
      this.repaint();
    } else if (m.type === "ink" && m.turn === this.turn) this.apply(m.op);
  }

  /** Something I did on the paper: shows at once here and goes to the others. False = it changed nothing. */
  draw(op: InkOp): boolean {
    if (!this.apply(op)) return false;
    this.outbox.push(op);
    return true;
  }

  /** The pen leaves the paper without finishing the stroke (the time is up, the drawing changed). */
  lift() {
    this.pen.cancel();
    this.outbox.drop();
  }

  /** End of a stroke: what was waiting goes now. */
  release() {
    this.pen.up();
    this.outbox.flush();
  }

  private apply(op: InkOp): boolean {
    const next = applyInk(this.shapes, op);
    if (!next) return false;
    const before = this.shapes;
    this.shapes = next;
    if (!this.ctx) return true;
    const last = next[next.length - 1];
    if (op.k === "undo") this.repaint();
    else if (op.k === "move" && last.t === "line") paintLine(this.ctx, last, (last.p.length - op.p.length) / 2);
    else {
      paint(this.ctx, last);
      if (op.k === "clear" || before.length > next.length) this.restart();
      this.keepUp();
    }
    return true;
  }

  private restart() {
    if (!this.copy) return;
    this.copy.count = 0;
    blank(this.copy.ctx);
  }

  /** Brings the copy closer once it is far behind. It never holds the last shapes: they can still grow or be undone. */
  private keepUp() {
    if (!this.copy || this.shapes.length - this.copy.count < BEHIND * 2) return;
    while (this.copy.count < this.shapes.length - BEHIND) paint(this.copy.ctx, this.shapes[this.copy.count++]);
  }

  private repaint() {
    if (!this.ctx) return;
    if (this.copy && this.copy.count >= this.shapes.length) this.restart();
    const from = Math.max(this.copy?.count ?? 0, this.shapes.map((s) => s.t).lastIndexOf("clear"));
    if (this.copy && from === this.copy.count) this.ctx.drawImage(this.copy.ctx.canvas, 0, 0);
    else blank(this.ctx);
    for (let i = from; i < this.shapes.length; i++) paint(this.ctx, this.shapes[i]);
    this.keepUp();
  }
}
