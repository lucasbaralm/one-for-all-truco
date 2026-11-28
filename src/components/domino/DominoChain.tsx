"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { layoutChain } from "@/lib/domino/chainLayout";
import type { PlacedTile, Side } from "@/lib/domino/engine";
import { tileKey } from "@/lib/domino/tiles";
import { DominoTileView } from "./DominoTile";

// The line on the table. Where each tile goes is decided by layoutChain (a pure, tested
// function: no overlaps, always inside the box): this component only measures the box (its
// aspect ratio), places each tile at the computed percentages and animates the newest one
// flying in. While a picked tile fits both ends, the two open ends become buttons.

/** Aspect ratio used before the first measurement (and on the server). */
export const DEFAULT_ASPECT = 1.6;
/** Biggest tile on the line, in px of its short side (a few tiles on a big table stay tile sized). */
export const MAX_UNIT_PX = 46;

export interface DominoChainProps {
  chain: PlacedTile[];
  start: number;
  /** Ends lit up for the picked tile (null = not choosing). */
  choosing?: { left: boolean; right: boolean } | null;
  onEnd?: (side: Side) => void;
  /** The newest tile comes flying from this offset (px), e.g. from the hand of who played it. */
  enter?: { tile: number; x: number; y: number } | null;
  /** Fixed aspect ratio (tests); otherwise the box is measured. */
  aspect?: number;
}

function useBox(fixed: number | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<{ aspect: number; height: number } | null>(null);
  useEffect(() => {
    if (fixed !== undefined) return;
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      // Rounded, so tiny size changes do not lay the line out again.
      if (width > 0 && height > 0) setMeasured({ aspect: Math.round((width / height) * 100) / 100, height: Math.round(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fixed]);
  return { ref, aspect: fixed ?? measured?.aspect ?? DEFAULT_ASPECT, height: fixed === undefined ? (measured?.height ?? null) : null };
}

const pct = (n: number) => `${(n * 100).toFixed(3)}%`;

export const DominoChain = memo(function DominoChain({ chain, start, choosing, onEnd, enter, aspect: fixed }: DominoChainProps) {
  const { ref, aspect, height } = useBox(fixed);
  // Measured box: the size cap is in px (and only the cap; the fit still uses the aspect ratio).
  const layout = useMemo(() => layoutChain(chain, start, aspect, height ? { maxUnit: MAX_UNIT_PX / height, maxUnitOfWidth: 1 } : {}), [chain, start, aspect, height]);
  const ends = chain.length > 0 ? { left: chain[0].left, right: chain[chain.length - 1].right } : null;

  return (
    <div ref={ref} className="dom-chain" data-domino-chain="" data-tiles={chain.length} data-aspect={aspect}>
      {layout.tiles.map((t) => {
        const p = chain[t.index];
        const fresh = enter && enter.tile === p.tile;
        return (
          <motion.div
            key={p.tile}
            className="dom-chaintile"
            data-chain-tile={tileKey(p.tile)}
            data-first={t.index === start ? "true" : undefined}
            style={{ left: pct(t.x), top: pct(t.y), width: pct(t.w), height: pct(t.h) }}
            initial={fresh ? { opacity: 0, x: enter.x, y: enter.y, scale: 1.3 } : false}
            animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 240, damping: 24 }}
          >
            <DominoTileView a={t.first} b={t.second} vertical={t.vertical} />
          </motion.div>
        );
      })}
      {choosing &&
        layout.ends &&
        ends &&
        (["left", "right"] as const)
          .filter((side) => choosing[side])
          .map((side) => {
            const r = layout.ends![side];
            return (
              <button
                key={side}
                type="button"
                className="dom-end"
                data-domino-end={side}
                data-end-number={ends[side]}
                aria-label={side === "left" ? `Jogar na ponta esquerda (${ends.left})` : `Jogar na ponta direita (${ends.right})`}
                style={{ left: pct(r.x), top: pct(r.y), width: pct(r.w), height: pct(r.h) }}
                onClick={() => onEnd?.(side)}
              />
            );
          })}
    </div>
  );
});
