"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import type { Card as GameCard } from "@/lib/game/rules";
import { PlayingCard } from "./PlayingCard";

// ─────────────────────────────────────────────────────────────────────────────
// HAND CARD: a draggable card in my hand. Dropping it onto the
// table (tableDropRef) actually plays the card; dropping anywhere else
// just reorganizes the hand (reorders to the position closest to where it landed). A
// tap without dragging does nothing, on purpose, so you don't play by accident
// while just trying to reorganize.
// ─────────────────────────────────────────────────────────────────────────────
export function HandCard({
  cardKey,
  card,
  hidden,
  theme,
  backIndex,
  isMyTurn,
  canDrag,
  marginLeftRem,
  fanAngle,
  layoutId,
  onRegisterRef,
  onPlay,
  onReorder,
  tableDropRef,
}: {
  cardKey: string;
  card: GameCard;
  hidden: boolean;
  theme: string;
  backIndex: number;
  isMyTurn: boolean;
  canDrag: boolean;
  marginLeftRem: number;
  fanAngle: number;
  layoutId: string;
  onRegisterRef: (key: string, el: HTMLDivElement | null) => void;
  onPlay: () => void;
  onReorder: (key: string, dropClientX: number) => void;
  tableDropRef: React.RefObject<HTMLDivElement | null>;
}) {
  const [dragging, setDragging] = useState(false);

  return (
    <motion.div
      ref={(el) => onRegisterRef(cardKey, el)}
      layout
      layoutId={layoutId}
      drag={canDrag}
      dragSnapToOrigin
      dragElastic={0.15}
      dragMomentum={false}
      // A real fan: each card rotates around a pivot below the hand
      // (transformOrigin), not its own center, so the fan opens "upwards"
      // with the tips rotating outward, like a deck held in the hand.
      animate={{ rotate: fanAngle }}
      whileHover={isMyTurn && !dragging ? { y: -24, zIndex: 50 } : {}}
      whileDrag={{ scale: 1.14, zIndex: 100, rotate: 0, boxShadow: "0 22px 36px rgba(0,0,0,0.55)" }}
      onDragStart={() => setDragging(true)}
      onDragEnd={(_e, info) => {
        setDragging(false);
        const tableRect = tableDropRef.current?.getBoundingClientRect();
        const droppedOnTable =
          !!tableRect &&
          info.point.x >= tableRect.left &&
          info.point.x <= tableRect.right &&
          info.point.y >= tableRect.top &&
          info.point.y <= tableRect.bottom;
        if (droppedOnTable && isMyTurn) {
          onPlay();
        } else {
          onReorder(cardKey, info.point.x);
        }
      }}
      transition={{ type: "spring", stiffness: 300, damping: 26 }}
      style={{ marginLeft: `${-marginLeftRem}rem`, transformOrigin: "50% 140%" }}
      data-hand-card=""
      className={`relative ${canDrag ? "cursor-grab active:cursor-grabbing" : "cursor-default opacity-90"}`}>
      <PlayingCard card={card} hidden={hidden} theme={theme} backIndex={backIndex} />
      {isMyTurn && !dragging && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 bg-yellow-400 rounded-full" />
      )}
    </motion.div>
  );
}
