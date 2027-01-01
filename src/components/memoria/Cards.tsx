"use client";

import { memo, useEffect, useState } from "react";
import { type DeckId, faceEmoji } from "@/lib/memoria/decks";
import { Azulejo } from "./Azulejo";
import { AZULEJOS, azulejoName } from "./azulejos";

/** How long a card takes to turn (the same as the transition in memoria.css). */
export const TURN_MS = 380;

/** What is drawn on a card; the size comes from the font-size around it. */
export function Face({ deck, face }: { deck: DeckId; face: number }) {
  const emoji = faceEmoji(deck, face);
  return emoji === null ? <Azulejo face={face} className="mem-tile" /> : <span aria-hidden="true">{emoji}</span>;
}

export const faceName = (deck: DeckId, face: number) => faceEmoji(deck, face) ?? azulejoName(AZULEJOS[face]);

/** The back: a net of diamonds with a little flower, the same on every card. */
export function CardBack() {
  return (
    <svg viewBox="0 0 80 80" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
      <rect width="80" height="80" fill="#0f766e" />
      <path d="M0 20 20 0M0 40 40 0M0 60 60 0M0 80 80 0M20 80 80 20M40 80 80 40M60 80 80 60M60 0 80 20M40 0 80 40M20 0 80 60M0 0 80 80M0 20 60 80M0 40 40 80M0 60 20 80" stroke="#14b8a6" strokeWidth="1.6" opacity=".55" />
      <circle cx="40" cy="40" r="17" fill="#0f766e" stroke="#99f6e4" strokeWidth="2" />
      {[0, 60, 120, 180, 240, 300].map((r) => (
        <ellipse key={r} cx="40" cy="32.5" rx="3.6" ry="6.5" fill="#ccfbf1" transform={`rotate(${r} 40 40)`} />
      ))}
      <circle cx="40" cy="40" r="3" fill="#f59e0b" />
    </svg>
  );
}

interface MemoryCardProps {
  at: number;
  deck: DeckId;
  /** null = down: nobody but the server knows what it is. */
  face: number | null;
  /** Who took it. */
  owner: { name: string; color: string } | null;
  /** The two cards that are up are not a pair. */
  missed: boolean;
  /** I can flip it now. */
  live: boolean;
  tabbable: boolean;
  onFlip: (at: number) => void;
}

export const MemoryCard = memo(function MemoryCard({ at, deck, face, owner, missed, live, tabbable, onFlip }: MemoryCardProps) {
  // The face stays only while the card turns back down; after that nothing on the page says what it was.
  const [shown, setShown] = useState(face);
  if (face !== null && face !== shown) setShown(face);
  useEffect(() => {
    if (face !== null) return;
    const t = setTimeout(() => setShown(null), TURN_MS);
    return () => clearTimeout(t);
  }, [face]);

  const state = owner ? "taken" : face !== null ? "up" : "down";
  const where = `Carta ${at + 1}`;
  const label = face === null ? `${where}, virada para baixo` : `${where}: ${faceName(deck, face)}${owner ? `, par de ${owner.name}` : ""}`;
  return (
    <button
      type="button"
      className={`mem-card ${missed && face !== null && !owner ? "mem-missed" : ""}`}
      style={{ "--at": at, "--owner": owner?.color } as React.CSSProperties}
      data-memoria-card={at}
      data-state={state}
      data-live={live ? "" : undefined}
      aria-label={label}
      // Not `disabled`: the focus must stay here for whoever plays with the keyboard.
      aria-disabled={!live}
      tabIndex={tabbable ? 0 : -1}
      onClick={() => onFlip(at)}
    >
      <span className="mem-turn">
        <span className="mem-side-back">
          <CardBack />
        </span>
        <span className="mem-side-face">{shown !== null && <span data-memoria-face={shown} className="contents"><Face deck={deck} face={shown} /></span>}</span>
      </span>
    </button>
  );
});
