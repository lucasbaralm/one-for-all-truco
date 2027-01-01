"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Move } from "@/lib/damas/board";
import type { DamasView } from "@/lib/damas/engine";
import { type Shown, hopPieces, settlePieces } from "@/lib/damas/steps";
import { TIMING } from "@/lib/damas/timing";
import { sfx } from "./sfx";

/** Which position of which match: a screen state made for one is worth nothing in the next. */
export const keyOfView = (v: DamasView) => `${v.gameNumber}-${v.moveNo}`;

const sameMove = (a: Move | null, b: { from: number; path: number[] } | null) => !!a && !!b && a.from === b.from && a.path.join() === b.path.join();

/**
 * The pieces as they are on the screen. A move that just arrived is replayed hop by hop, except the one I made here (the
 * piece is already there). `busy` = still replaying.
 */
export function useBoard(view: DamasView) {
  const key = keyOfView(view);
  const [table, setTable] = useState<{ key: string; pieces: Shown[] }>(() => ({ key, pieces: settlePieces([], view.board) }));
  const [busy, setBusy] = useState(false);
  const before = useRef({ game: view.gameNumber, move: view.moveNo, board: view.board });
  const walked = useRef<{ from: number; path: number[] } | null>(null);

  useEffect(() => {
    const { game, move, board } = before.current;
    if (game === view.gameNumber && move === view.moveNo) return;
    before.current = { game: view.gameNumber, move: view.moveNo, board: view.board };
    const { last } = view;
    const mine = sameMove(last, walked.current);
    walked.current = null;
    // Not the very next move (another match, or I was away): straight to the board of now.
    if (game !== view.gameNumber || view.moveNo !== move + 1 || !last) {
      setTable((t) => ({ key, pieces: settlePieces(t.pieces, view.board) }));
      setBusy(false);
      return;
    }
    const crowned = view.events.some((e) => e.t === "move" && e.crowned);
    const land = () => {
      setTable((t) => ({ key, pieces: settlePieces(t.pieces, view.board) }));
      setBusy(false);
      if (crowned) sfx.crown();
    };
    setTable((t) => {
      const pieces = settlePieces(t.pieces, board);
      return { key, pieces: mine ? last.path.reduce((all, _, i) => hopPieces(all, last, i), pieces) : pieces };
    });
    if (mine) return land();
    setBusy(true);
    const timers = last.path.map((_, i) =>
      setTimeout(() => {
        setTable((t) => ({ key, pieces: hopPieces(t.pieces, last, i) }));
        if (last.captured.length > 0) sfx.capture();
        else sfx.move();
      }, 60 + i * TIMING.HOP_MS)
    );
    timers.push(setTimeout(land, 60 + last.path.length * TIMING.HOP_MS));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one replay per move
  }, [key]);

  /** The move I am sending was already played on this screen. */
  const played = useCallback((from: number, path: number[]) => {
    walked.current = { from, path };
  }, []);

  return { table, busy: busy || table.key !== key, played };
}
