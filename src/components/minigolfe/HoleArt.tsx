"use client";

import { type ReactNode, memo, useId } from "react";
import { BAR_R, CUP_R, type Hole, type Point, type Zone, onGreen } from "@/lib/minigolfe/physics";
import { mulberry32 } from "@/lib/random";

// The hole as a garden of cut paper: every piece is a flat shape with the shadow of the sheet it was glued on. Only what
// never moves is here (it is drawn once per hole); balls, flag, pinwheel and gates are in Field.tsx.

const path = (points: readonly Point[]) => points.map((p) => `${p.x},${p.y}`).join(" ");
const PETALS = ["#ff8fab", "#ffd166", "#ffffff", "#ff9f5a", "#c9a7ff"];

function Flower({ x, y, r, color }: { x: number; y: number; r: number; color: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {[0, 72, 144, 216, 288].map((a) => (
        <ellipse key={a} cx={0} cy={-r * 0.75} rx={r * 0.46} ry={r * 0.72} fill={color} transform={`rotate(${a})`} />
      ))}
      <circle r={r * 0.36} fill="#f4b400" />
    </g>
  );
}

function Leaf({ x, y, r, turn }: { x: number; y: number; r: number; turn: number }) {
  return <path d={`M0 ${-r} C ${r * 0.9} ${-r * 0.4}, ${r * 0.7} ${r * 0.6}, 0 ${r} C ${-r * 0.7} ${r * 0.6}, ${-r * 0.9} ${-r * 0.4}, 0 ${-r} Z`} transform={`translate(${x} ${y}) rotate(${turn})`} fill={turn % 2 < 1 ? "#2f7d46" : "#39915a"} />;
}

/** Leaves and flowers around the green, always the same ones for each hole. */
function Garden({ hole }: { hole: Hole }) {
  const rng = mulberry32([...hole.id].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) >>> 0);
  const far = (x: number, y: number) => [0, 1, 2, 3, 4, 5, 6, 7].every((k) => !onGreen(hole, x + Math.cos((k * Math.PI) / 4) * 30, y + Math.sin((k * Math.PI) / 4) * 30)) && !onGreen(hole, x, y);
  const pieces: ReactNode[] = [];
  for (let i = 0; i < 500 && pieces.length < 60; i++) {
    const x = Math.round(rng() * hole.w);
    const y = Math.round(rng() * hole.h);
    const r = 11 + rng() * 11;
    const turn = Math.round(rng() * 360);
    const flower = rng() < 0.4;
    const color = PETALS[Math.floor(rng() * PETALS.length)];
    if (!far(x, y)) continue;
    pieces.push(flower ? <Flower key={i} x={x} y={y} r={r * 0.8} color={color} /> : <Leaf key={i} x={x} y={y} r={r} turn={turn} />);
  }
  return <>{pieces}</>;
}

const zone = (z: Zone, grow = 0) =>
  "rx" in z ? { cx: z.cx, cy: z.cy, rx: z.rx + grow, ry: z.ry + grow } : { cx: z.x + z.w / 2, cy: z.y + z.h / 2, rx: z.w / 2 + grow, ry: z.h / 2 + grow };

function HoleArtBase({ hole }: { hole: Hole }) {
  const id = useId();
  const clip = `${id}-green`;
  const green = path(hole.green);
  return (
    <>
      <defs>
        <clipPath id={clip}>
          <polygon points={green} />
        </clipPath>
        {hole.water?.map((z, i) => (
          <clipPath key={i} id={`${id}-water${i}`}>
            <ellipse {...zone(z)} />
          </clipPath>
        ))}
      </defs>

      <rect width={hole.w} height={hole.h} rx={30} fill="#1f5c38" />
      <Garden hole={hole} />

      {/* the wooden border, with its shadow on the garden */}
      <polygon points={green} transform="translate(5 8)" fill="none" stroke="#0b2a18" strokeOpacity={0.45} strokeWidth={30} strokeLinejoin="round" />
      <polygon points={green} fill="none" stroke="#a8652c" strokeWidth={28} strokeLinejoin="round" />
      <polygon points={green} fill="none" stroke="#d99a55" strokeWidth={18} strokeLinejoin="round" />

      <g clipPath={`url(#${clip})`}>
        <rect width={hole.w} height={hole.h} fill="#93d958" />
        {Array.from({ length: Math.ceil(hole.w / 100) }, (_, i) => (
          <rect key={i} x={i * 100} width={50} height={hole.h} fill="#a2e368" />
        ))}

        {hole.slopes?.map((s, i) => {
          const steep = Math.hypot(s.push.x, s.push.y);
          const turn = (Math.atan2(s.push.y, s.push.x) * 180) / Math.PI;
          const across = 58;
          const cols = Math.max(1, Math.floor(s.w / across));
          const rows = Math.max(1, Math.floor(s.h / across));
          return (
            <g key={i}>
              <rect x={s.x} y={s.y} width={s.w} height={s.h} fill={steep > 330 ? "#6fbd3f" : "#82cb4b"} />
              {Array.from({ length: cols * rows }, (_, k) => {
                const x = s.x + ((k % cols) + 0.5) * (s.w / cols);
                const y = s.y + (Math.floor(k / cols) + 0.5) * (s.h / rows);
                return <path key={k} d="M-9 -13 L6 0 L-9 13" transform={`translate(${x} ${y}) rotate(${turn})`} fill="none" stroke="#e8ffd0" strokeOpacity={0.75} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />;
              })}
            </g>
          );
        })}

        {hole.sand?.map((z, i) => (
          <g key={i}>
            <ellipse {...zone(z, 7)} fill="#c99b4d" />
            <ellipse {...zone(z)} fill="#f6dfa0" />
            {Array.from({ length: 16 }, (_, k) => {
              const e = zone(z);
              const a = k * 2.399;
              const d = Math.sqrt((k + 0.5) / 16) * 0.85;
              return <circle key={k} cx={e.cx + Math.cos(a) * e.rx * d} cy={e.cy + Math.sin(a) * e.ry * d} r={3} fill="#dcb868" />;
            })}
          </g>
        ))}

        {hole.water?.map((z, i) => {
          const e = zone(z);
          return (
            <g key={i}>
              <ellipse {...zone(z, 8)} fill="#e9f7c4" />
              <ellipse {...e} fill="#2b87c4" />
              <g clipPath={`url(#${id}-water${i})`}>
                <ellipse {...e} cx={e.cx + 5} cy={e.cy + 9} fill="#4db5ee" />
                {[-0.45, 0, 0.45].map((k) => (
                  <path key={k} d={`M${e.cx - e.rx} ${e.cy + k * e.ry * 1.3} q 22 -12 44 0 t 44 0 t 44 0 t 44 0 t 44 0 t 44 0 t 44 0 t 44 0`} fill="none" stroke="#bfe8ff" strokeOpacity={0.7} strokeWidth={4} strokeLinecap="round" />
                ))}
              </g>
              {/* a paper duck on each lake */}
              <g transform={`translate(${e.cx + (i % 2 ? e.rx * 0.4 : -e.rx * 0.4)} ${e.cy}) scale(${i % 2 ? 1 : -1} 1)`}>
                <ellipse cx={3} cy={6} rx={21} ry={12} fill="#1d5f8d" opacity={0.4} />
                <path d="M-20 -4 Q -10 -10 2 -6 Q 16 -4 18 4 Q 10 14 -4 13 Q -18 12 -20 -4 Z" fill="#ffd34d" />
                <circle cx={15} cy={-9} r={9} fill="#ffd34d" />
                <path d="M22 -10 l 10 2 l -9 5 Z" fill="#ff8a3d" />
                <circle cx={17} cy={-11} r={1.8} fill="#222" />
              </g>
            </g>
          );
        })}

        {/* the shadow of the border on the grass */}
        <polygon points={green} transform="translate(4 7)" fill="none" stroke="#2c5c16" strokeOpacity={0.35} strokeWidth={12} strokeLinejoin="round" />
        <polygon points={green} fill="none" stroke="#d99a55" strokeWidth={4} strokeLinejoin="round" />
      </g>

      {/* tee */}
      <g transform={`translate(${hole.tee.x} ${hole.tee.y})`}>
        <rect x={-26} y={-34} width={52} height={68} rx={10} fill="#5c9e34" />
        <rect x={-26} y={-34} width={52} height={68} rx={10} fill="none" stroke="#e8ffd0" strokeOpacity={0.6} strokeWidth={3} strokeDasharray="7 7" />
      </g>

      {/* cup */}
      <circle cx={hole.cup.x} cy={hole.cup.y} r={CUP_R + 5} fill="#e8ffd0" opacity={0.85} />
      <circle cx={hole.cup.x} cy={hole.cup.y} r={CUP_R} fill="#143018" />
      <circle cx={hole.cup.x + 2} cy={hole.cup.y + 4} r={CUP_R - 5} fill="#07150a" />

      {hole.bars?.map(({ a, b }, i) => (
        <g key={i} strokeLinecap="round">
          <line x1={a.x + 4} y1={a.y + 7} x2={b.x + 4} y2={b.y + 7} stroke="#2c5c16" strokeOpacity={0.4} strokeWidth={BAR_R * 2} />
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#a8652c" strokeWidth={BAR_R * 2} />
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#e0a663" strokeWidth={BAR_R} />
        </g>
      ))}

      {hole.bumpers?.map((b, i) => (
        <g key={i} transform={`translate(${b.x} ${b.y})`}>
          <circle cx={4} cy={8} r={b.r} fill="#2c5c16" opacity={0.4} />
          <circle r={b.r} fill="#b3261e" />
          <circle r={b.r - 5} fill="#ef4f45" />
          {[0, 1, 2, 3, 4].map((k) => (
            <circle key={k} cx={Math.cos(k * 1.2566) * b.r * 0.52} cy={Math.sin(k * 1.2566) * b.r * 0.52} r={b.r * 0.16} fill="#fff4e0" />
          ))}
          <circle r={b.r * 0.2} fill="#fff4e0" />
        </g>
      ))}
    </>
  );
}
export const HoleArt = memo(HoleArtBase);
