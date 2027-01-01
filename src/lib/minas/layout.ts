// How big the squares of the field are on a screen, and what a click on my copy means. Pure, so it can be tested.

import { type FieldId, type Squares, around } from "./engine";

/** Smaller than this nobody can touch a square: the field scrolls inside its box instead. */
export const MIN_SQUARE = 20;
export const MAX_SQUARE = 54;
/** With the magnifying glass on, for fingers on a small screen. */
export const ZOOM_SQUARE = 34;

/** The biggest square (whole pixels) with which the field fits in the box. */
export function squareSize(cols: number, rows: number, width: number, height: number, zoom = false): number {
  const fit = Math.floor(Math.min(width / cols, height / rows));
  return Math.max(zoom ? ZOOM_SQUARE : MIN_SQUARE, Math.min(MAX_SQUARE, fit));
}

export const isOpen = (square: string) => square >= "0" && square <= "8";
/** The square after moving with the arrow keys (stops at the edges). */
export function stepFrom(at: number, cols: number, rows: number, key: string): number {
  const [r, c] = [Math.floor(at / cols), at % cols];
  if (key === "ArrowUp" && r > 0) return at - cols;
  if (key === "ArrowDown" && r < rows - 1) return at + cols;
  if (key === "ArrowLeft" && c > 0) return at - 1;
  if (key === "ArrowRight" && c < cols - 1) return at + 1;
  return at;
}

export type Tap = { do: "open" | "flag" | "around" } | { do: "hint"; squares: number[] } | null;

/**
 * What touching a square does: `flagging` = with the flag in hand (right button, long press, or the switch). A number
 * with all its flags opens what is around it; one that is still missing flags only shows which squares it talks about.
 */
export function tapOn(field: FieldId, squares: Squares, at: number, flagging: boolean): Tap {
  const here = squares[at];
  if (here === undefined) return null;
  if (here === "?") return { do: flagging ? "flag" : "open" };
  // A flag protects its square: digging there takes no effect until the flag is out.
  if (here === "f") return flagging ? { do: "flag" } : null;
  if (!isOpen(here) || here === "0") return null;
  const near = around(field, at);
  const closed = near.filter((i) => squares[i] === "?");
  if (closed.length === 0) return null;
  const marked = near.filter((i) => squares[i] === "f" || squares[i] === "x").length;
  return marked === Number(here) ? { do: "around" } : { do: "hint", squares: closed };
}
