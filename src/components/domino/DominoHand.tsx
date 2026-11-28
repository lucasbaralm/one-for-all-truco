"use client";

import { memo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { tileLabel } from "@/lib/domino/labels";
import { tileKey, tileOf } from "@/lib/domino/tiles";
import { DominoTileView } from "./DominoTile";

// My hand: one standing tile per button. On my turn the tiles that fit are lifted and lit
// (data-legal="true"), the others are dimmed and disabled. Each button carries
// data-domino-tile="a-b", which is how the end to end test finds the tile it wants.

export interface DominoHandProps {
  hand: number[];
  /** Tiles that can be played now. */
  legal: Set<number>;
  myTurn: boolean;
  /** Tile picked, waiting for the end to be chosen. */
  selected: number | null;
  onPick?: (tile: number) => void;
}

export const DominoHand = memo(function DominoHand({ hand, legal, myTurn, selected, onPick }: DominoHandProps) {
  return (
    <div className="dom-handrow" data-domino-hand="" style={{ ["--n" as string]: String(Math.max(hand.length, 1)) }}>
      <AnimatePresence initial={false}>
        {hand.map((tile) => {
          const playable = myTurn && legal.has(tile);
          const picked = selected === tile;
          const t = tileOf(tile);
          return (
            <motion.button
              key={tile}
              type="button"
              layout
              className={`dom-handtile ${playable ? "cursor-pointer" : "cursor-default"}`}
              data-domino-tile={tileKey(tile)}
              data-legal={playable ? "true" : "false"}
              data-selected={picked ? "true" : undefined}
              disabled={!playable}
              aria-pressed={picked}
              aria-label={`Jogar ${tileLabel(tile)}`}
              onClick={() => onPick?.(tile)}
              initial={{ y: -40, opacity: 0, scale: 0.7 }}
              animate={{ y: picked ? -14 : playable ? -6 : 0, opacity: 1, scale: 1 }}
              exit={{ y: -60, opacity: 0, transition: { duration: 0.15 } }}
              whileHover={playable && !picked ? { y: -12 } : undefined}
              transition={{ type: "spring", stiffness: 380, damping: 28 }}
            >
              <DominoTileView a={t.a} b={t.b} vertical dim={myTurn && !playable} glow={playable && !picked} selected={picked} />
            </motion.button>
          );
        })}
      </AnimatePresence>
    </div>
  );
});
