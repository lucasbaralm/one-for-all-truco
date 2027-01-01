"use client";

/* eslint-disable react-hooks/set-state-in-effect -- a refused or lost move gives the piece back */

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { SIZE, isDark, isKing, sideOf, squareName } from "@/lib/damas/board";
import type { DamasView } from "@/lib/damas/engine";
import { isWhole, nextSteps, origins, pathTo, takenBy } from "@/lib/damas/steps";
import { PieceArt } from "./PieceArt";
import { sfx } from "./sfx";
import { useBoard } from "./useBoard";

// The board and the hand on it. Touch a piece and then where it lands (square by square in a multiple capture), or drag
// it. The move is only sent when it is whole; until then touching anywhere else gives the piece back.

interface Walk {
  /** The position it belongs to. */
  key: string;
  from: number;
  path: number[];
  sent: boolean;
  /** Put down by dragging: it is already under the finger, nothing to animate. */
  dropped: boolean;
}

interface Drag {
  from: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  on: boolean;
}

/** Fingers shake: less than this is a tap. */
const DRAG_PX = 7;
/** The server didn't answer the move (connection lost): the piece comes back. */
const LOST_MS = 4000;

const DARK = Array.from({ length: SIZE * SIZE }, (_, sq) => sq).filter(isDark);

interface DamasBoardProps {
  view: DamasView;
  onMove: (from: number, path: number[]) => void;
  /** A notice about a piece that can't move. */
  onRefuse: (why: "must" | "blocked") => void;
  /** An error came from the server: whatever was on the way is given back. */
  refused: boolean;
  /** The last move finished on the screen. */
  onSettled: (settled: boolean) => void;
}

export function DamasBoard({ view, onMove, onRefuse, refused, onSettled }: DamasBoardProps) {
  const { table, busy, played } = useBoard(view);
  const [held, setWalk] = useState<Walk | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const justDragged = useRef(false);
  const squares = useRef<HTMLDivElement>(null);

  const walk = held?.key === table.key ? held : null;
  const { moves, mySide } = view;
  const canPlay = !busy && moves.length > 0 && !walk?.sent;
  const from = origins(moves);
  const forced = moves.length > 0 && moves[0].captured.length > 0;
  const steps = canPlay && walk ? nextSteps(moves, walk.from, walk.path) : [];
  const jumped = walk ? takenBy(moves, walk.from, walk.path) : [];
  // Black sees the board from the other side: my pieces are always at the bottom.
  const flip = mySide === "black";
  const place = (sq: number) => (flip ? SIZE * SIZE - 1 - sq : sq);
  const cell = (sq: number) => ({ left: `${(place(sq) % SIZE) * 12.5}%`, top: `${Math.floor(place(sq) / SIZE) * 12.5}%` });

  useEffect(() => onSettled(!busy), [busy, onSettled]);
  useEffect(() => {
    if (refused) setWalk(null);
  }, [refused]);
  const sent = walk?.sent ?? false;
  useEffect(() => {
    if (!sent) return;
    const t = setTimeout(() => setWalk(null), LOST_MS);
    return () => clearTimeout(t);
  }, [sent]);

  const go = (origin: number, path: number[], dropped: boolean) => {
    const whole = isWhole(moves, origin, path);
    setWalk({ key: table.key, from: origin, path, sent: whole, dropped });
    if (forced) sfx.capture();
    else sfx.move();
    if (!whole) return;
    played(origin, path);
    onMove(origin, path);
  };

  const tap = (sq: number) => {
    if (!canPlay) return;
    const path = walk && pathTo(moves, walk.from, walk.path, sq);
    if (walk && path) return go(walk.from, path, false);
    if (from.includes(sq) && walk?.from !== sq) {
      sfx.pick();
      return setWalk({ key: table.key, from: sq, path: [], sent: false, dropped: false });
    }
    setWalk(null);
    if (sideOf(view.board[sq]) === mySide && !from.includes(sq)) onRefuse(forced ? "must" : "blocked");
  };

  // ── dragging ──
  const squareAt = (x: number, y: number): number | null => {
    const box = squares.current?.getBoundingClientRect();
    if (!box) return null;
    const col = Math.floor(((x - box.left) / box.width) * SIZE);
    const row = Math.floor(((y - box.top) / box.height) * SIZE);
    return col < 0 || col >= SIZE || row < 0 || row >= SIZE ? null : place(row * SIZE + col);
  };
  const grab = (e: React.PointerEvent, sq: number) => {
    if (!canPlay || e.button !== 0) return;
    // The piece in the middle of a capture stands on its last landing; any other one starts from its square.
    const standing = walk && walk.path.length > 0 ? walk.path[walk.path.length - 1] : null;
    const origin = sq === standing ? walk!.from : from.includes(sq) && standing === null ? sq : null;
    if (origin === null) return;
    const path = sq === standing ? walk!.path : [];
    const set = (d: Drag | null) => {
      dragRef.current = d;
      setDrag(d);
    };
    set({ from: origin, x: e.clientX, y: e.clientY, dx: 0, dy: 0, on: false });
    const move = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = ev.clientX - d.x;
      const dy = ev.clientY - d.y;
      const on = d.on || dx * dx + dy * dy > DRAG_PX * DRAG_PX;
      if (on && !d.on) setWalk({ key: table.key, from: origin, path, sent: false, dropped: false });
      if (on) set({ ...d, dx, dy, on });
    };
    const end = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      const d = dragRef.current;
      set(null);
      if (!d?.on) return; // it was a tap: the click takes care of it
      justDragged.current = true;
      setTimeout(() => (justDragged.current = false), 0);
      const to = ev.type === "pointerup" ? squareAt(ev.clientX, ev.clientY) : null;
      const next = to === null ? null : pathTo(moves, origin, path, to);
      if (next) go(origin, next, true);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const standing = walk ? (walk.path[walk.path.length - 1] ?? walk.from) : null;
  const last = busy ? null : view.last;
  const files = "abcdefgh".split("");
  const show = (i: number) => (flip ? SIZE - 1 - i : i);

  return (
    <div className="damas-board" data-damas-board="" data-flip={flip ? "" : undefined} data-busy={busy ? "" : undefined}>
      {files.map((_, i) => (
        <span key={`f${i}`} className="damas-label" style={{ left: `${3.8 + (show(i) * 92.4) / 8}%`, width: "11.55%", bottom: 0, height: "3.8%" }}>
          {files[i]}
        </span>
      ))}
      {files.map((_, i) => (
        <span key={`r${i}`} className="damas-label" style={{ top: `${3.8 + (show(i) * 92.4) / 8}%`, height: "11.55%", left: 0, width: "3.8%" }}>
          {SIZE - i}
        </span>
      ))}
      <div ref={squares} className="damas-squares">
        {!walk && last && [last.from, ...last.path].map((sq, i) => <span key={`l${i}`} className="damas-cell damas-mark-last" style={cell(sq)} />)}
        {walk && <span className="damas-cell damas-mark-from" style={cell(walk.from)} />}

        <AnimatePresence initial={false}>
          {table.pieces.map((p) => {
            const inHand = walk?.from === p.sq;
            const sq = inHand ? standing! : p.sq;
            const at = place(sq);
            const dragging = inHand && !!drag?.on;
            const gone = p.taken || jumped.includes(p.sq);
            const must = canPlay && forced && !walk && from.includes(p.sq);
            return (
              <motion.div
                key={p.id}
                className={`damas-cell damas-piece ${must ? "damas-must" : ""}`}
                style={{ left: 0, top: 0 }}
                initial={{ x: `${(at % SIZE) * 100}%`, y: `${Math.floor(at / SIZE) * 100}%`, opacity: 0 }}
                animate={{ x: `${(at % SIZE) * 100}%`, y: `${Math.floor(at / SIZE) * 100}%`, opacity: gone ? 0.4 : 1 }}
                exit={{ opacity: 0, scale: 0.4 }}
                transition={{ duration: inHand && walk?.dropped ? 0 : 0.2, ease: "easeOut" }}
                data-piece={p.piece}
                data-at={sq}
                data-moving={inHand ? "" : undefined}
                data-taken={gone ? "" : undefined}
              >
                <motion.div
                  className="h-full w-full"
                  animate={{ x: dragging ? drag!.dx : 0, y: dragging ? drag!.dy : 0, scale: dragging ? 1.16 : inHand && !walk?.sent ? 1.08 : 1 }}
                  transition={{ duration: dragging || (inHand && walk?.dropped) ? 0 : 0.15 }}
                >
                  <PieceArt piece={p.piece} />
                </motion.div>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {DARK.map((sq) => {
          const piece = view.board[sq];
          const side = sideOf(piece);
          const what = side ? `, ${isKing(piece) ? "dama" : "pedra"} ${side === "white" ? "clara" : "escura"}` : "";
          const step = steps.includes(sq);
          return (
            <button
              key={sq}
              type="button"
              className="damas-cell damas-square"
              style={cell(sq)}
              aria-label={`${squareName(sq)}${what}${step ? ", pode ir pra cá" : ""}`}
              data-square={squareName(sq)}
              data-step={step ? "" : undefined}
              data-can={canPlay && (step || from.includes(sq)) ? "" : undefined}
              onPointerDown={(e) => grab(e, sq)}
              onClick={() => {
                if (!justDragged.current) tap(sq);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
