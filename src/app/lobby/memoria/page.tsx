"use client";

import { useState } from "react";
import { MemoriaSettings } from "@/components/memoria/MemoriaSettings";
import { RULES } from "@/components/memoria/rules";
import { GameLobbyPage } from "@/components/roomkit/GameLobbyPage";
import type { DeckId } from "@/lib/memoria/decks";
import { DEFAULT_PAIRS } from "@/lib/memoria/engine";
import { MAX_BOTS } from "@/lib/memoria/setup";

export default function MemoriaLobby() {
  const [deck, setDeck] = useState<DeckId>("bichos");
  const [pairs, setPairs] = useState(DEFAULT_PAIRS);
  return (
    <GameLobbyPage
      game="memoria"
      blurb="Vire duas, ache o par e não esqueça onde estava aquela."
      rules={RULES}
      bots={{
        counts: Array.from({ length: MAX_BOTS }, (_, i) => i + 1),
        initial: 1,
        hints: { easy: "Esquece quase tudo que vê", medium: "Lembra de metade das cartas", hard: "Quase nunca esquece uma carta" },
        extra: <MemoriaSettings deck={deck} pairs={pairs} onDeck={setDeck} onPairs={setPairs} />,
        query: `&deck=${deck}&pairs=${pairs}`,
      }}
    />
  );
}
