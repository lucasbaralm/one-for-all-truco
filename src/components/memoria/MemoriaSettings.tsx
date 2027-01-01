"use client";

import { Choice } from "@/components/roomkit/SeatLobby";
import { DECK_BLURB, DECK_IDS, DECK_LABEL, type DeckId } from "@/lib/memoria/decks";
import { PAIR_CHOICES } from "@/lib/memoria/engine";
import { Face } from "./Cards";
import "./memoria.css";

const SAMPLE = [0, 7, 9, 12, 18, 23];

/** Deck and size, in the waiting room and on the page of the game. Without the callbacks it only shows them. */
export function MemoriaSettings({ deck, pairs, onDeck, onPairs }: { deck: DeckId; pairs: number; onDeck?: (deck: DeckId) => void; onPairs?: (pairs: number) => void }) {
  return (
    <>
      <div className="space-y-2">
        <Choice label="Baralho" options={DECK_IDS.map((d) => ({ value: d, label: DECK_LABEL[d] }))} value={deck} onChange={onDeck} hint={DECK_BLURB[deck]} />
        <div className="flex gap-1.5" data-memoria-sample={deck}>
          {SAMPLE.map((face) => (
            <span key={face} className="grid h-10 w-10 place-items-center overflow-hidden rounded-lg bg-[#fbf6ea] text-2xl leading-none">
              <Face deck={deck} face={face} />
            </span>
          ))}
        </div>
      </div>
      <Choice<number> label="Cartas na mesa" options={PAIR_CHOICES.map((n) => ({ value: n, label: `${n * 2}` }))} value={pairs} onChange={onPairs} hint={`${pairs} pares para achar`} />
    </>
  );
}
