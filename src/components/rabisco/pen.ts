// From the movement of the pointer to what goes on the paper and on the network. No React and no canvas here.

import { type InkOp, MAX_NUMBERS_PER_OP, PAPER_H, PAPER_W } from "@/lib/rabisco/ink";

/** Points closer than this (paper units) to the previous one add nothing to the stroke. */
const MIN_STEP = 2.5;
/** How long the points wait to travel together. */
export const SEND_EVERY_MS = 40;

type Point = [x: number, y: number];
const inside = ([x, y]: Point) => x >= 0 && y >= 0 && x <= PAPER_W && y <= PAPER_H;
const onPaper = ([x, y]: Point): Point => [Math.min(PAPER_W, Math.max(0, Math.round(x))), Math.min(PAPER_H, Math.max(0, Math.round(y)))];

/** One stroke at a time. Leaving the paper lifts the pen (no line along the edge); coming back starts another stroke. */
export class Pen {
  private ink: { c: number; s: number } | null = null;
  private last: Point = [0, 0];
  /** Point too close to the last one: only kept if the stroke ends there. */
  private tail: Point | null = null;
  private off = false;

  constructor(private readonly emit: (op: InkOp) => void) {}

  get active() {
    return this.ink !== null;
  }

  down(x: number, y: number, c: number, s: number) {
    this.ink = { c, s };
    this.start([x, y]);
  }

  private start(at: Point) {
    this.off = false;
    this.tail = null;
    this.last = onPaper(at);
    this.emit({ k: "down", ...this.ink!, p: [...this.last] });
  }

  move(points: readonly Point[]) {
    if (!this.ink) return;
    let out: number[] = [];
    const flush = () => {
      if (out.length > 0) this.emit({ k: "move", p: out });
      out = [];
    };
    for (const point of points) {
      if (!inside(point)) {
        if (!this.off) out.push(...(this.last = onPaper(point)));
        this.off = true;
        this.tail = null;
      } else if (this.off) {
        flush();
        this.start(point);
      } else {
        const p = onPaper(point);
        const near = Math.hypot(p[0] - this.last[0], p[1] - this.last[1]) < MIN_STEP;
        this.tail = near ? p : null;
        if (!near) out.push(...(this.last = p));
      }
    }
    flush();
  }

  up() {
    if (this.ink && this.tail && (this.tail[0] !== this.last[0] || this.tail[1] !== this.last[1])) this.emit({ k: "move", p: [...this.tail] });
    this.cancel();
  }

  /** The drawing changed under the pen: what is left of this stroke doesn't count. */
  cancel() {
    this.ink = null;
    this.tail = null;
  }
}

/** Joins the movements of a few milliseconds in one message; anything else goes at once, after what was waiting. */
export class Outbox {
  private waiting: number[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly post: (op: InkOp) => void) {}

  push(op: InkOp) {
    if (op.k !== "move") {
      this.flush();
      this.post(op);
      return;
    }
    this.waiting.push(...op.p);
    this.timer ??= setTimeout(() => this.flush(), SEND_EVERY_MS);
  }

  flush() {
    const points = this.drop();
    for (let i = 0; i < points.length; i += MAX_NUMBERS_PER_OP) this.post({ k: "move", p: points.slice(i, i + MAX_NUMBERS_PER_OP) });
  }

  /** Forgets (and returns) what was waiting. */
  drop(): number[] {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const points = this.waiting;
    this.waiting = [];
    return points;
  }
}
