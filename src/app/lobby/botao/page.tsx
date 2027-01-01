"use client";

import { useState } from "react";
import { GOAL_OPTIONS } from "@/components/botao/BotaoRoom";
import { BOTAO_RULES } from "@/components/botao/rules";
import { GameLobbyPage } from "@/components/roomkit/GameLobbyPage";
import { Choice } from "@/components/roomkit/SeatLobby";
import { type GOAL_CHOICES, DEFAULT_GOALS } from "@/lib/botao/engine";

export default function BotaoLobby() {
  const [goals, setGoals] = useState<(typeof GOAL_CHOICES)[number]>(DEFAULT_GOALS);
  return (
    <GameLobbyPage
      game="botao"
      blurb="Puxe, mire e solte. Três toques pra botar a bola na rede."
      rules={BOTAO_RULES}
      bots={{
        counts: [1],
        initial: 1,
        hints: { easy: "A mão treme e ele chuta sem pensar muito", medium: "Escolhe bem, mas erra a mira de vez em quando", hard: "Testa dezenas de jogadas e quase não treme" },
        extra: <Choice label="Vence quem fizer" options={GOAL_OPTIONS} value={goals} onChange={setGoals} />,
        query: `&goals=${goals}`,
      }}
    />
  );
}
