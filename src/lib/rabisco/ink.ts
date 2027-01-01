// The drawing, as data: a list of shapes that the server keeps and every screen paints the same way. The pen moves in
// small messages (`InkOp`) that everybody applies to their own copy with the same function, so nobody ever sends the whole
// drawing again. Coordinates are whole numbers on a fixed paper (PAPER_W x PAPER_H), whatever the size of the screen.

export const PAPER_W = 1000;
export const PAPER_H = 750;

/** Ink colors (the index travels in the messages). The first one is the paper: the eraser paints with it. */
export const INK_COLORS = [
  "#ffffff", "#1c1917", "#78716c", "#d6d3d1", "#dc2626", "#fb7185", "#ea580c", "#f59e0b", "#fde047",
  "#166534", "#4ade80", "#0e7490", "#38bdf8", "#1d4ed8", "#7c3aed", "#d946ef", "#7c2d12", "#d6a77a",
] as const;
export const COLOR_NAMES = [
  "Borracha", "Preto", "Cinza", "Cinza claro", "Vermelho", "Rosa", "Laranja", "Mostarda", "Amarelo",
  "Verde escuro", "Verde", "Petróleo", "Azul claro", "Azul", "Roxo", "Magenta", "Marrom", "Bege",
] as const;
export const ERASER = 0;
/** Pen widths, in paper units. */
export const INK_SIZES = [5, 12, 26, 56] as const;

/** Limits of one drawing: plenty for a careful one, and they keep the saved room small. */
export const MAX_NUMBERS_PER_OP = 400;
export const MAX_NUMBERS = 40_000;
export const MAX_SHAPES = 900;
/** The bucket is the slow one to repaint: whoever arrives paints the whole drawing at once. */
export const MAX_FILLS = 150;

export type Shape =
  /** A pen stroke: x,y,x,y... */
  | { t: "line"; c: number; s: number; p: number[] }
  /** Paint bucket. */
  | { t: "fill"; c: number; x: number; y: number }
  | { t: "clear" };

export type InkOp =
  /** The pen touched the paper. */
  | { k: "down"; c: number; s: number; p: number[] }
  /** The same stroke goes on. */
  | { k: "move"; p: number[] }
  | { k: "fill"; c: number; x: number; y: number }
  /** Takes back the last shape (a "limpar" too). */
  | { k: "undo" }
  | { k: "clear" };

const inside = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
const isPoints = (p: unknown): p is number[] =>
  Array.isArray(p) && p.length >= 2 && p.length % 2 === 0 && p.length <= MAX_NUMBERS_PER_OP && p.every((v, i) => inside(v, i % 2 === 0 ? PAPER_W : PAPER_H));

/** Rebuilds the op from what arrived on the network (only known fields, everything within range); null = refuse. */
export function parseInkOp(raw: unknown): InkOp | null {
  if (!raw || typeof raw !== "object") return null;
  const op = raw as Record<string, unknown>;
  const color = inside(op.c, INK_COLORS.length - 1) ? op.c : null;
  switch (op.k) {
    case "down":
      return color !== null && inside(op.s, INK_SIZES.length - 1) && isPoints(op.p) ? { k: "down", c: color, s: op.s, p: [...op.p] } : null;
    case "move":
      return isPoints(op.p) ? { k: "move", p: [...op.p] } : null;
    case "fill":
      return color !== null && inside(op.x, PAPER_W - 1) && inside(op.y, PAPER_H - 1) ? { k: "fill", c: color, x: op.x, y: op.y } : null;
    case "undo":
    case "clear":
      return { k: op.k };
    default:
      return null;
  }
}

export const inkNumbers = (shapes: readonly Shape[]) => shapes.reduce((n, s) => n + (s.t === "line" ? s.p.length : 2), 0);

/** Applies an op; null = it changes nothing or goes over the limits. */
export function applyInk(shapes: readonly Shape[], op: InkOp): Shape[] | null {
  const last = shapes[shapes.length - 1];
  switch (op.k) {
    case "down":
      if (shapes.length >= MAX_SHAPES || inkNumbers(shapes) + op.p.length > MAX_NUMBERS) return null;
      return [...shapes, { t: "line", c: op.c, s: op.s, p: op.p }];
    case "move":
      if (last?.t !== "line" || inkNumbers(shapes) + op.p.length > MAX_NUMBERS) return null;
      return [...shapes.slice(0, -1), { ...last, p: [...last.p, ...op.p] }];
    case "fill":
      if (shapes.length >= MAX_SHAPES || shapes.filter((x) => x.t === "fill").length >= MAX_FILLS) return null;
      return [...shapes, { t: "fill", c: op.c, x: op.x, y: op.y }];
    case "undo":
      return shapes.length > 0 ? shapes.slice(0, -1) : null;
    case "clear": {
      if (!last || last.t === "clear") return null;
      // Only what came after the previous "limpar" can still be brought back by an undo: the rest is gone for good.
      const from = shapes.map((s) => s.t).lastIndexOf("clear");
      return [...shapes.slice(from + 1), { t: "clear" }];
    }
  }
}

/** The shapes that are still on the paper (what comes after the last "limpar"). */
export const visibleShapes = (shapes: readonly Shape[]) => shapes.slice(shapes.map((s) => s.t).lastIndexOf("clear") + 1);
