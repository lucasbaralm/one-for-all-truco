"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FINISHED, IN_BASE, LudoColor, pieceCenter } from "@/lib/ludo/board";
import type { LudoState } from "@/lib/ludo/engine";
import { TIMING, moveAnimationMs } from "@/lib/ludo/timing";
import { TrailPoint, trailPoints } from "@/lib/ludo/trail";
import { sfx } from "./sfx";

// The server sends states "all at once" (the die already rolled, the piece already on the
// new square). To turn that into animation (die spinning, piece hopping square by square,
// capture flying back to the base) this hook keeps a queue of states and
// "plays" them in order: what the screen shows (`view`) lags a little behind the
// real state until each step's animation finishes.

export type MotionKind = "step" | "exit" | "return" | "snap";

export interface BoardEffect {
  id: number;
  kind: "capture" | "home";
  /** In square units, on the "canonical" board (before rotating for display). */
  x: number;
  y: number;
  color: LudoColor;
}

/** Trail of the last move: the path walked, drawn and then slowly erased. */
export interface BoardTrail {
  id: number;
  color: LudoColor;
  /** Square centers, on the "canonical" board (before rotating for display). */
  points: TrailPoint[];
  /** How long the stroke takes to be drawn (follows the piece walking). */
  drawMs: number;
}

/** After being drawn, the trail stays visible for this long before vanishing. */
export const TRAIL_LINGER_MS = 2400;

export interface AnimatedView {
  /** Last state already "shown" (turn, phase, legal moves...). */
  state: LudoState | null;
  /** Progress of each piece as drawn right now (by player id). */
  pieces: Record<string, number[]>;
  /** How each piece should move to its next position. Key: `${id}:${piece}`. */
  motion: Record<string, MotionKind>;
  /** Piece that is hopping right now (highlight + little hop). */
  hop: { key: number; playerId: string; piece: number } | null;
  dice: number | null;
  diceRolling: boolean;
  diceKey: number;
  /** An animation is running: no clicking the die/pieces in the meantime. */
  busy: boolean;
  effects: BoardEffect[];
  trail: BoardTrail | null;
}

export const pieceKey = (playerId: string, piece: number) => `${playerId}:${piece}`;

/**\n * How to go from the last shown state (`prev`) to the one that just arrived:\n *  • "move" / "roll": animates ONE move or ONE roll, and only if the next state\n *    is exactly the following one (counter +1);\n *  • "snapshot": jumps straight there: first screen, hidden tab (its timers\n *    lag), another match, lobby, or counters that jumped (reconnection).\n */
export function planTransition(prev: LudoState | null, next: LudoState, hidden: boolean): "snapshot" | "move" | "roll" {
  if (!prev || hidden || next.gameNumber !== prev.gameNumber || next.phase === "lobby" || prev.phase === "lobby") {
    return "snapshot";
  }
  if (next.moveSeq === prev.moveSeq + 1 && next.lastMove) return "move";
  if (next.rollSeq === prev.rollSeq + 1 && next.lastRoll) return "roll";
  return "snapshot";
}

export function snapshot(state: LudoState | null): AnimatedView {
  const pieces: Record<string, number[]> = {};
  const motion: AnimatedView["motion"] = {};
  state?.players.forEach((p) => {
    pieces[p.id] = [...p.pieces];
    p.pieces.forEach((_, i) => {
      motion[pieceKey(p.id, i)] = "snap";
    });
  });
  return {
    state,
    pieces,
    motion,
    hop: null,
    dice: state?.dice ?? null,
    diceRolling: false,
    diceKey: state?.rollSeq ?? 0,
    busy: false,
    effects: [],
    trail: null,
  };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

let effectSeq = 0;
let hopSeq = 0;
let trailSeq = 0;

export function useLudoAnimator(incoming: LudoState | null): AnimatedView {
  const [view, setViewState] = useState<AnimatedView>(() => snapshot(incoming));
  const viewRef = useRef(view);
  const queueRef = useRef<LudoState[]>([]);
  const processingRef = useRef(false);
  const shownRef = useRef<LudoState | null>(incoming);
  const lastIncomingRef = useRef<LudoState | null>(incoming);
  const aliveRef = useRef(true);

  const setView = useCallback((next: AnimatedView | ((v: AnimatedView) => AnimatedView)) => {
    const value = typeof next === "function" ? next(viewRef.current) : next;
    viewRef.current = value;
    setViewState(value);
  }, []);

  const show = useCallback(
    (state: LudoState) => {
      shownRef.current = state;
      // Ongoing effects (explosions) and the trail survive the snapshot: they erase themselves.
      setView((v) => ({ ...snapshot(state), effects: v.effects, trail: v.trail }));
    },
    [setView]
  );

  const addEffect = useCallback(
    (effect: Omit<BoardEffect, "id">, ms: number) => {
      const id = ++effectSeq;
      setView((v) => ({ ...v, effects: [...v.effects, { ...effect, id }] }));
      setTimeout(() => {
        if (aliveRef.current) setView((v) => ({ ...v, effects: v.effects.filter((e) => e.id !== id) }));
      }, ms);
    },
    [setView]
  );

  const addTrail = useCallback(
    (trail: Omit<BoardTrail, "id">) => {
      const id = ++trailSeq;
      setView((v) => ({ ...v, trail: { ...trail, id } }));
      setTimeout(() => {
        if (aliveRef.current) setView((v) => (v.trail?.id === id ? { ...v, trail: null } : v));
      }, trail.drawMs + TRAIL_LINGER_MS);
    },
    [setView]
  );

  const animateRoll = useCallback(
    async (prev: LudoState, next: LudoState) => {
      sfx.roll();
      setView((v) => ({
        ...v,
        state: prev,
        dice: next.dice,
        diceRolling: true,
        diceKey: next.rollSeq,
        busy: true,
      }));
      await sleep(TIMING.DICE_MS);
      if (!aliveRef.current) return;
      if (next.dice) sfx.rollResult(next.dice);
      show(next);
    },
    [setView, show]
  );

  const animateMove = useCallback(
    async (prev: LudoState, next: LudoState) => {
      const lm = next.lastMove;
      if (!lm) {
        show(next);
        return;
      }
      const mover = prev.players.find((p) => p.id === lm.playerId);
      if (!mover) {
        show(next);
        return;
      }
      const key = pieceKey(mover.id, lm.piece);
      const setMoverProgress = (progress: number, kind: MotionKind) =>
        setView((v) => ({
          ...v,
          busy: true,
          pieces: { ...v.pieces, [mover.id]: v.pieces[mover.id].map((x, i) => (i === lm.piece ? progress : x)) },
          motion: { ...v.motion, [key]: kind },
          hop: { key: ++hopSeq, playerId: mover.id, piece: lm.piece },
        }));

      setView((v) => ({ ...v, busy: true }));
      addTrail({
        color: mover.color,
        points: trailPoints(mover.color, lm.piece, lm.from, lm.to),
        drawMs: Math.max(250, moveAnimationMs({ ...lm, captures: [], finished: false })),
      });

      if (lm.from === IN_BASE) {
        sfx.exitBase();
        setMoverProgress(lm.to, "exit");
        await sleep(TIMING.EXIT_MS);
      } else {
        for (let p = lm.from + 1; p <= lm.to; p++) {
          if (!aliveRef.current) return;
          sfx.step(p - lm.from);
          setMoverProgress(p, "step");
          await sleep(TIMING.STEP_MS);
        }
      }
      if (!aliveRef.current) return;

      if (lm.finished) {
        sfx.home();
        addEffect({ kind: "home", ...pieceCenter(mover.color, FINISHED, lm.piece), color: mover.color }, 1400);
        await sleep(TIMING.HOME_MS);
      }

      if (lm.captures.length > 0) {
        sfx.capture();
        const where = pieceCenter(mover.color, lm.to);
        addEffect({ kind: "capture", x: where.x, y: where.y, color: mover.color }, 1100);
        setView((v) => {
          const pieces = { ...v.pieces };
          const motion = { ...v.motion };
          for (const c of lm.captures) {
            pieces[c.playerId] = pieces[c.playerId].map((x, i) => (i === c.piece ? IN_BASE : x));
            motion[pieceKey(c.playerId, c.piece)] = "return";
          }
          return { ...v, pieces, motion, hop: null };
        });
        await sleep(TIMING.CAPTURE_MS);
      }
      if (!aliveRef.current) return;
      show(next);
    },
    [addEffect, addTrail, setView, show]
  );

  const transition = useCallback(
    async (prev: LudoState | null, next: LudoState) => {
      const hidden = typeof document !== "undefined" && document.hidden;
      const plan = planTransition(prev, next, hidden);
      if (plan === "move") await animateMove(prev!, next);
      else if (plan === "roll") await animateRoll(prev!, next);
      else show(next);
    },
    [animateMove, animateRoll, show]
  );

  const pump = useCallback(async () => {
    if (processingRef.current) return;
    processingRef.current = true;
    try {
      while (queueRef.current.length > 0 && aliveRef.current) {
        // Too far behind (tab in the background, connection that came back): jumps to the current state.
        if (queueRef.current.length > 3) {
          const latest = queueRef.current[queueRef.current.length - 1];
          queueRef.current = [];
          show(latest);
          break;
        }
        const next = queueRef.current.shift()!;
        await transition(shownRef.current, next);
      }
    } finally {
      processingRef.current = false;
    }
  }, [show, transition]);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!incoming || incoming === lastIncomingRef.current) return;
    lastIncomingRef.current = incoming;
    queueRef.current.push(incoming);
    void pump();
  }, [incoming, pump]);

  return view;
}
