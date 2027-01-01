"use client";

import { X } from "lucide-react";
import { ACTIONS, ACTION_KINDS, CHARS, COPIES } from "@/lib/conchavo/cards";
import type { ConchavoView } from "@/lib/conchavo/engine";
import { ACTION_INFO, CHAR_INFO } from "@/lib/conchavo/labels";
import { CharCard, charColor } from "./Cards";
import { seenElsewhere } from "./table";

/** Who is who, what each one does and stops, and how many of the 3 cards I have already seen. */
export function Characters({ view, onClose }: { view: ConchavoView; onClose: () => void }) {
  return (
    <div className="cv-sheet-bg" onClick={onClose}>
      <div role="dialog" aria-label="Personagens" className="cv-sheet" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>Quem é quem no arraial</h2>
          <button type="button" onClick={onClose} aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </header>
        <ul>
          {CHARS.map((char) => {
            const info = CHAR_INFO[char];
            const action = ACTION_KINDS.find((a) => ACTIONS[a].char === char)!;
            const stops = ACTIONS[action].blockers;
            const seen = seenElsewhere(view, char, "");
            return (
              <li key={char} style={charColor(char)} data-character={char}>
                <CharCard char={char} className="cv-sheet-card" />
                <div>
                  <p className="cv-sheet-action">
                    {ACTION_INFO[action].icon} {ACTION_INFO[action].name}
                  </p>
                  <p>{info.power}</p>
                  {info.defense && <p className="cv-sheet-defense">✋ {info.defense}</p>}
                  <p className="cv-sheet-small">
                    {stops.length > 0 ? `Quem barra: ${stops.map((c) => CHAR_INFO[c].name).join(" ou ")}.` : "Ninguém barra, só dá pra duvidar."} Você já viu {seen} de {COPIES}.
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
