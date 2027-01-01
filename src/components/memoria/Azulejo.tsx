import type { ReactNode } from "react";
import { AZULEJOS, type AzulejoSpec } from "./azulejos";

// Draws one tile of the "Azulejos" deck (100 x 100), in the blue and white of the old Portuguese and Brazilian walls.

const INK = {
  claro: { ground: "#f8fafc", line: "#1d4ed8", soft: "#93c5fd" },
  escuro: { ground: "#1e3a8a", line: "#f1f5f9", soft: "#60a5fa" },
} as const;
const OCHRE = "#eab308";

type Colors = (typeof INK)[AzulejoSpec["tone"]];

/** The same drawing turned to the four corners (or sides). */
const four = (draw: ReactNode, from = 0) => [0, 90, 180, 270].map((r) => <g key={r} transform={`rotate(${r + from} 50 50)`}>{draw}</g>);

const CENTER: Record<AzulejoSpec["center"], (c: Colors) => ReactNode> = {
  flor: (c) => (
    <>
      {four(<ellipse cx="50" cy="33" rx="7.5" ry="15" fill={c.line} />)}
      {four(<ellipse cx="50" cy="35" rx="5" ry="12" fill={c.soft} />, 45)}
    </>
  ),
  estrela: (c) => (
    <>
      <rect x="32" y="32" width="36" height="36" fill={c.line} />
      <rect x="32" y="32" width="36" height="36" fill={c.line} transform="rotate(45 50 50)" />
      <circle cx="50" cy="50" r="14" fill={c.soft} />
    </>
  ),
  losango: (c) => (
    <>
      <path d="M50 20 80 50 50 80 20 50Z" fill={c.line} />
      <path d="M50 29 71 50 50 71 29 50Z" fill={c.ground} />
      <path d="M50 36 64 50 50 64 36 50Z" fill={c.soft} />
    </>
  ),
  trevo: (c) => (
    <>
      {four(<circle cx="50" cy="36" r="13" fill={c.line} />)}
      {four(<circle cx="50" cy="36" r="6" fill={c.soft} />)}
      <rect x="41" y="41" width="18" height="18" fill={c.line} />
    </>
  ),
};

const CORNER: Record<AzulejoSpec["corner"], (c: Colors) => ReactNode> = {
  arco: (c) => (
    <>
      <circle cx="0" cy="0" r="25" fill="none" stroke={c.line} strokeWidth="5" />
      <circle cx="0" cy="0" r="14" fill={c.soft} />
    </>
  ),
  folha: (c) => (
    <>
      <path d="M4 4C22 4 27 14 27 27 14 27 4 22 4 4Z" fill={c.line} />
      <path d="M8 8 23 23" stroke={c.soft} strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  degrau: (c) => (
    <>
      <path d="M0 0H30V8H20V20H8V30H0Z" fill={c.line} />
      <rect width="9" height="9" fill={c.soft} />
    </>
  ),
};

export function Azulejo({ face, className }: { face: number; className?: string }) {
  const { center, corner, tone } = AZULEJOS[face];
  const c = INK[tone];
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <rect width="100" height="100" fill={c.ground} />
      {four(CORNER[corner](c))}
      {CENTER[center](c)}
      <circle cx="50" cy="50" r="5" fill={OCHRE} />
      <rect x="1.5" y="1.5" width="97" height="97" fill="none" stroke={c.line} strokeWidth="3" />
    </svg>
  );
}
