"use client";

import { memo } from "react";

// One domino tile drawn in SVG: ivory body, a divider with a brass pin, and the pips of each
// half laid out like a die (the 6 in two rows of three, turned with the tile). It always fills
// its parent box: the parent decides the size (hand: var(--dt); line: the layout rectangle).
// `back` draws a face down tile (the other players' hands).

/** Pip centers in a 100 x 100 half, for a STANDING tile (the 6 in two columns of three). */
const PIPS: Record<number, [number, number][]> = {
  0: [],
  1: [[50, 50]],
  2: [
    [27, 27],
    [73, 73],
  ],
  3: [
    [25, 25],
    [50, 50],
    [75, 75],
  ],
  4: [
    [27, 27],
    [73, 27],
    [27, 73],
    [73, 73],
  ],
  5: [
    [25, 25],
    [75, 25],
    [50, 50],
    [25, 75],
    [75, 75],
  ],
  6: [
    [28, 22],
    [28, 50],
    [28, 78],
    [72, 22],
    [72, 50],
    [72, 78],
  ],
};

export interface DominoTileViewProps {
  /** Number on the left (lying) or on top (standing). */
  a: number;
  /** Number on the right (lying) or at the bottom (standing). */
  b: number;
  vertical?: boolean;
  back?: boolean;
  /** Dimmed: cannot be played now. */
  dim?: boolean;
  /** Highlighted (playable). */
  glow?: boolean;
  /** Picked, waiting for the end to be chosen. */
  selected?: boolean;
  className?: string;
}

function Half({ n, ox, oy, swap }: { n: number; ox: number; oy: number; swap: boolean }) {
  return (
    <>
      {PIPS[n].map(([x, y], i) => (
        <circle key={i} data-pip="" cx={ox + (swap ? y : x)} cy={oy + (swap ? x : y)} r={9.5} fill="#1c1917" />
      ))}
    </>
  );
}

export const DominoTileView = memo(function DominoTileView({ a, b, vertical = false, back, dim, glow, selected, className = "" }: DominoTileViewProps) {
  const w = vertical ? 100 : 200;
  const h = vertical ? 200 : 100;
  const stroke = selected ? "#f59e0b" : glow ? "#facc15" : "#d6d3d1";
  const label = back ? "Pedra virada" : `Pedra ${a} e ${b}`;
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className={`block h-full w-full select-none ${dim ? "opacity-45" : ""} ${className}`}
      role="img"
      aria-label={label}
      data-domino-face={back ? "back" : `${Math.min(a, b)}-${Math.max(a, b)}`}
      style={glow || selected ? { filter: `drop-shadow(0 0 6px ${selected ? "rgba(245,158,11,0.95)" : "rgba(250,204,21,0.8)"})` } : undefined}
    >
      <rect x={3} y={3} width={w - 6} height={h - 6} rx={14} fill={back ? "#292524" : "#fffaf0"} stroke={back ? "#57534e" : stroke} strokeWidth={selected || glow ? 7 : 4} />
      {back ? (
        <rect x={w / 2 - 20} y={h / 2 - 20} width={40} height={40} rx={8} fill="none" stroke="#78716c" strokeWidth={4} transform={`rotate(45 ${w / 2} ${h / 2})`} />
      ) : (
        <>
          {vertical ? <line x1={14} y1={100} x2={86} y2={100} stroke="#a8a29e" strokeWidth={4} /> : <line x1={100} y1={14} x2={100} y2={86} stroke="#a8a29e" strokeWidth={4} />}
          <circle cx={w / 2} cy={h / 2} r={5} fill="#b45309" />
          <Half n={a} ox={0} oy={0} swap={!vertical} />
          <Half n={b} ox={vertical ? 0 : 100} oy={vertical ? 100 : 0} swap={!vertical} />
        </>
      )}
    </svg>
  );
});
