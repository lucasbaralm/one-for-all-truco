"use client";

import { type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, memo, useEffect, useRef, useState } from "react";
import type { Squares } from "@/lib/minas/engine";
import { isOpen, stepFrom } from "@/lib/minas/layout";
import { FlagIcon, MineIcon } from "./icons";

// My copy of the field. The clicks are heard once, on the grid; what each one does is decided outside (tapOn).

/** Finger held on a square for this long = flag. */
const LONG_PRESS_MS = 360;
/** Moving more than this is scrolling, not pressing. */
const SLOP_PX = 10;

/** Something I just did there and the server has not answered yet. */
export type Mark = "dig" | "flag" | "unflag";

const LABEL: Record<string, string> = { "?": "fechada", f: "com bandeira", x: "mina que explodiu", m: "mina", w: "bandeira errada", "0": "vazia" };

const Square = memo(function Square({ at, cols, square, mark, hinted, reachable }: { at: number; cols: number; square: string; mark?: Mark; hinted: boolean; reachable: boolean }) {
  const [row, col] = [Math.floor(at / cols), at % cols];
  const look =
    square === "x" ? "minas-boom"
    : square === "m" ? "minas-shown"
    : square === "w" ? "minas-wrong"
    : isOpen(square) ? `minas-earth minas-n${square}`
    : mark === "dig" ? "minas-digging"
    : `minas-grass${hinted ? " minas-hint" : ""}${mark === "flag" ? " minas-flagging" : ""}`;
  const flag = square === "w" || (square === "f" && mark !== "unflag") || (square === "?" && mark === "flag");
  return (
    <button
      type="button"
      className={`minas-sq ${look}${(row + col) % 2 ? " minas-alt" : ""}`}
      data-at={at}
      data-sq={square}
      data-mark={mark}
      tabIndex={reachable ? 0 : -1}
      aria-label={`Linha ${row + 1}, coluna ${col + 1}: ${LABEL[square] ?? square}`}
      style={square === "m" ? { animationDelay: `${(at % 11) * 60}ms` } : undefined}
    >
      {isOpen(square) && square !== "0" ? square : flag ? <FlagIcon /> : square === "x" ? <MineIcon lit /> : square === "m" ? <MineIcon /> : null}
    </button>
  );
});

interface MinasFieldProps {
  cols: number;
  rows: number;
  squares: Squares;
  size: number;
  /** Wood around the field, in pixels. */
  fence: number;
  marks: ReadonlyMap<number, Mark>;
  hint: readonly number[];
  /** Nothing can be touched now. */
  off: boolean;
  onTap: (at: number, flagging: boolean) => void;
}

export function MinasField({ cols, rows, squares, size, fence, marks, hint, off, onTap }: MinasFieldProps) {
  const grid = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number; type: string; timer: ReturnType<typeof setTimeout> | null; used: boolean } | null>(null);
  /** The one square the Tab key reaches; the arrows move it. */
  const [cursor, setCursor] = useState(Math.floor(rows / 2) * cols + Math.floor(cols / 2));

  const cancel = () => {
    if (press.current?.timer) clearTimeout(press.current.timer);
    if (press.current) press.current.timer = null;
  };
  useEffect(() => cancel, []);

  const squareAt = (target: EventTarget): number | null => {
    const at = (target as Element).closest?.("[data-at]")?.getAttribute("data-at");
    return at ? Number(at) : null;
  };

  const onPointerDown = (e: PointerEvent) => {
    cancel();
    const at = squareAt(e.target);
    press.current = { x: e.clientX, y: e.clientY, type: e.pointerType, timer: null, used: false };
    if (at === null || e.pointerType === "mouse") return;
    press.current.timer = setTimeout(() => {
      if (!press.current) return;
      press.current.timer = null;
      press.current.used = true; // the click that comes when the finger leaves doesn't count
      navigator.vibrate?.(18);
      onTap(at, true);
    }, LONG_PRESS_MS);
  };
  const onPointerMove = (e: PointerEvent) => {
    const p = press.current;
    if (p?.timer && Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLOP_PX) cancel();
  };
  const onClick = (e: MouseEvent) => {
    cancel();
    const at = squareAt(e.target);
    if (at === null || press.current?.used) return;
    setCursor(at);
    onTap(at, false);
  };
  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    const at = squareAt(e.target);
    // On a touch screen the long press above already did it.
    if (at !== null && (press.current?.type ?? "mouse") === "mouse") onTap(at, true);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const at = squareAt(e.target);
    if (at === null) return;
    press.current = null;
    if (e.key === "f" || e.key === "F") return onTap(at, true);
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    const next = stepFrom(at, cols, rows, e.key);
    setCursor(next);
    grid.current?.querySelector<HTMLElement>(`[data-at="${next}"]`)?.focus();
  };

  return (
    <div className="minas-fence" style={{ padding: fence }}>
      <div
        ref={grid}
        className="minas-grid"
        style={{ gridTemplateColumns: `repeat(${cols}, ${size}px)`, "--sq": `${size}px` } as CSSProperties}
        role="group"
        aria-label="Seu campo"
        data-minas-grid=""
        data-off={off}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onClick={onClick}
        onContextMenu={onContextMenu}
        onKeyDown={onKeyDown}
      >
        {[...squares].map((square, at) => (
          <Square key={at} at={at} cols={cols} square={square} mark={marks.get(at)} hinted={hint.includes(at)} reachable={at === cursor} />
        ))}
      </div>
    </div>
  );
}
