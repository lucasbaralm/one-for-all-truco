import { memo } from "react";
import { EDGE } from "@/lib/sinuca/aim";
import { FOOT_SPOT, HEAD_X, LONG_RAILS, POCKETS, SHORT_RAIL, TABLE_H, TABLE_W } from "@/lib/sinuca/physics";
import { BallShade } from "./Ball";

/** How deep the rubber is, from the cloth to the wood. */
const RUBBER = 15;

const rail = (from: number, to: number, at: (along: number, out: number) => string) => [at(from, 0), at(to, 0), at(to + RUBBER * 0.75, RUBBER), at(from - RUBBER * 0.75, RUBBER)].join(" ");

/** Everything on the table that doesn't move, in units of the cloth. */
export const TableArt = memo(function TableArt() {
  const rubbers = [
    ...LONG_RAILS.flatMap(([a, b]) => [rail(a, b, (x, o) => `${x},${-o}`), rail(a, b, (x, o) => `${x},${TABLE_H + o}`)]),
    rail(SHORT_RAIL[0], SHORT_RAIL[1], (y, o) => `${-o},${y}`),
    rail(SHORT_RAIL[0], SHORT_RAIL[1], (y, o) => `${TABLE_W + o},${y}`),
  ];
  const marks = [1, 2, 3, 5, 6, 7].flatMap((k) => [[(TABLE_W * k) / 8, -EDGE * 0.68], [(TABLE_W * k) / 8, TABLE_H + EDGE * 0.68]]).concat([1, 2, 3].flatMap((k) => [[-EDGE * 0.68, (TABLE_H * k) / 4], [TABLE_W + EDGE * 0.68, (TABLE_H * k) / 4]]));
  return (
    <>
      <defs>
        <BallShade />
        <linearGradient id="sinuca-wood" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8a5227" />
          <stop offset="0.5" stopColor="#6a3b18" />
          <stop offset="1" stopColor="#4c280e" />
        </linearGradient>
        <radialGradient id="sinuca-cloth" cx="0.5" cy="0.5" r="0.75">
          <stop offset="0" stopColor="#1f9a6c" />
          <stop offset="0.6" stopColor="#137a54" />
          <stop offset="1" stopColor="#0b5a3d" />
        </radialGradient>
        <radialGradient id="sinuca-hole">
          <stop offset="0.55" stopColor="#050505" />
          <stop offset="1" stopColor="#1d1a17" />
        </radialGradient>
      </defs>
      <rect x={-EDGE} y={-EDGE} width={TABLE_W + EDGE * 2} height={TABLE_H + EDGE * 2} rx={34} fill="url(#sinuca-wood)" stroke="#2e1707" strokeWidth={3} />
      {[0.25, 0.45, 0.8].map((k) => (
        <rect key={k} x={-EDGE * k - RUBBER * 0.6} y={-EDGE * k - RUBBER * 0.6} width={TABLE_W + (EDGE * k + RUBBER * 0.6) * 2} height={TABLE_H + (EDGE * k + RUBBER * 0.6) * 2} rx={30} fill="none" stroke="#000" strokeOpacity={0.1} strokeWidth={2} />
      ))}
      <rect x={-RUBBER} y={-RUBBER} width={TABLE_W + RUBBER * 2} height={TABLE_H + RUBBER * 2} rx={8} fill="url(#sinuca-cloth)" />
      <path d={`M${HEAD_X} 0 V${TABLE_H}`} stroke="#eafff5" strokeOpacity={0.22} strokeWidth={2} />
      <circle cx={FOOT_SPOT.x} cy={FOOT_SPOT.y} r={4} fill="#eafff5" opacity={0.3} />
      {rubbers.map((points) => (
        <polygon key={points} points={points} fill="#0d6646" stroke="#0a4b33" strokeWidth={1.5} strokeLinejoin="round" />
      ))}
      {marks.map(([x, y]) => (
        <circle key={`${x},${y}`} cx={x} cy={y} r={3.4} fill="#f4e3bd" opacity={0.85} />
      ))}
      {POCKETS.map((p) => (
        <g key={`${p.x},${p.y}`}>
          <circle cx={p.x} cy={p.y} r={p.r * 0.92} fill="#2a1a0e" />
          <circle cx={p.x} cy={p.y} r={p.r * 0.8} fill="url(#sinuca-hole)" />
        </g>
      ))}
    </>
  );
});
