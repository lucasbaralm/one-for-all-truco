"use client";

/* Appears and disappears in reaction to the die rolling, which is why the effect updates state. */
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import type { ColorTokens } from "./colors";
import { LudoDice } from "./LudoDice";
import type { AnimatedView } from "./useLudoAnimator";

// The big die in the CENTER of the board, where the eye is: on your turn it asks for the
// click ("Rolar!"); on other players' turns it rolls there, shows the number for a
// moment and disappears (the number stays on the panel of whoever played). It is always
// mounted, only the opacity changes: a cube mounted already on the final face would not spin.

/** How long the number stays in the center after the die stops. */
export const RESULT_LINGER_MS = 1100;

interface LudoCenterDiceProps {
  view: AnimatedView;
  canRoll: boolean;
  onRoll: () => void;
  color: ColorTokens;
}

export function LudoCenterDice({ view, canRoll, onRoll, color }: LudoCenterDiceProps) {
  const [lingering, setLingering] = useState(false);
  const wasRolling = useRef(false);

  useEffect(() => {
    if (view.diceRolling) {
      wasRolling.current = true;
      setLingering(true);
      return;
    }
    if (wasRolling.current) {
      wasRolling.current = false;
      const t = setTimeout(() => setLingering(false), RESULT_LINGER_MS);
      return () => clearTimeout(t);
    }
  }, [view.diceRolling, view.diceKey]);

  const visible = canRoll || view.diceRolling || lingering;

  return (
    <motion.div
      className="absolute left-1/2 top-1/2 z-[58]"
      style={{ x: "-50%", y: "-50%", ["--dice" as string]: "calc(var(--s) * 0.15)", pointerEvents: canRoll ? "auto" : "none" }}
      initial={false}
      animate={{ opacity: visible ? 1 : 0, scale: visible ? 1 : 0.5 }}
      transition={{ duration: 0.2 }}
    >
      <div
        className="rounded-[28%] p-[calc(var(--dice)*0.16)]"
        style={{ background: "rgba(0,0,0,0.42)", boxShadow: `0 0 0 2px ${color.main}, 0 10px 30px rgba(0,0,0,0.5)` }}
      >
        <LudoDice value={view.dice} rolling={view.diceRolling} rollKey={view.diceKey} canRoll={canRoll} onRoll={onRoll} color={color} />
      </div>
    </motion.div>
  );
}
