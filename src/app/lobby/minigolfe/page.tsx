"use client";

import { useState } from "react";
import { HOLE_HINT, HOLE_OPTIONS } from "@/components/minigolfe/MinigolfeRoom";
import { MINIGOLFE_RULES } from "@/components/minigolfe/rules";
import { GameLobbyPage } from "@/components/roomkit/GameLobbyPage";
import { Choice } from "@/components/roomkit/SeatLobby";
import { DEFAULT_HOLES, type HOLE_CHOICES } from "@/lib/minigolfe/engine";

export default function MinigolfeLobby() {
  const [holes, setHoles] = useState<(typeof HOLE_CHOICES)[number]>(DEFAULT_HOLES);
  return (
    <GameLobbyPage
      game="minigolfe"
      blurb="Todo mundo taca ao mesmo tempo. Menos tacadas, melhor."
      rules={MINIGOLFE_RULES}
      bots={{
        counts: [1, 2, 3, 4, 5, 7],
        initial: 3,
        hints: { easy: "Mira mais ou menos e cai muito na água", medium: "Conhece o campo, mas a mão treme", hard: "Estuda cada tacada e adora uma tabela" },
        extra: <Choice label="Tamanho do campo" options={HOLE_OPTIONS} value={holes} onChange={setHoles} hint={HOLE_HINT} />,
        query: `&holes=${holes}`,
      }}
    />
  );
}
