import type { CSSProperties } from "react";

// The toy chips. Colors by value; --v21-chip (vinteum.css) is the size.

const COLOR: Record<number, string> = { 1: "#64748b", 5: "#d9480f", 10: "#1971c2", 25: "#2b8a3e", 50: "#6741d9" };

export function Chip({ value, label }: { value: number; label?: string }) {
  return (
    <span className="v21-chip" style={{ "--v21-color": COLOR[value] ?? COLOR[50] } as CSSProperties}>
      <span>{label ?? value}</span>
    </span>
  );
}

/** The fewest chips that make `amount`, the biggest at the bottom. */
export function chipsOf(amount: number): number[] {
  const out: number[] = [];
  let left = amount;
  for (const v of [50, 25, 10, 5, 1]) {
    while (left >= v) {
      out.push(v);
      left -= v;
    }
  }
  return out;
}

const SHOWN = 6;

/** The bet on the felt: a small pile, with the number under it. */
export function BetSpot({ amount, className = "" }: { amount: number; className?: string }) {
  const chips = chipsOf(amount).slice(0, SHOWN);
  return (
    <div className={`v21-spot ${className}`} data-v21-spot={amount}>
      <div className="v21-pile" aria-hidden="true">
        {chips.map((v, i) => (
          <span key={i} style={{ bottom: `${i * 14}%` }}>
            <Chip value={v} />
          </span>
        ))}
      </div>
      <p>{amount > 0 ? amount : "aposta"}</p>
    </div>
  );
}
