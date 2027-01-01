"use client";

import { CONCHAVO_RULES } from "@/components/conchavo/rules";
import { GameLobbyPage } from "@/components/roomkit/GameLobbyPage";

export default function ConchavoLobby() {
  return (
    <GameLobbyPage
      game="conchavo"
      blurb="No Arraial do Cochicho todo mundo tem um segredo, e quase todo mundo mente sobre ele. Minta melhor."
      rules={CONCHAVO_RULES}
      bots={{
        counts: [1, 2, 3, 4, 5],
        initial: 3,
        hints: { easy: "Mente à toa e acredita em quase tudo", medium: "Blefa de vez em quando e desconfia do que não fecha", hard: "Conta as cartas, guarda o que espiou e escolhe bem a hora de duvidar" },
      }}
    />
  );
}
