"use client";

import { DAMAS_RULES } from "@/components/damas/rules";
import { GameLobbyPage } from "@/components/roomkit/GameLobbyPage";

export default function DamasLobby() {
  return (
    <GameLobbyPage
      game="damas"
      blurb="As regras brasileiras: captura obrigatória, lei da maioria e dama que voa pelo tabuleiro."
      rules={DAMAS_RULES}
      bots={{
        counts: [1],
        initial: 1,
        hints: {
          easy: "Só olha o lance de agora, e às vezes joga qualquer coisa",
          medium: "Pensa alguns lances à frente, mas ainda cai em armadilha",
          hard: "Calcula as trocas até o fim e não perdoa peça solta",
        },
      }}
    />
  );
}
