"use client";

import { useState } from "react";
import { FieldChoice } from "@/components/minas/MinasRoom";
import { MINAS_RULES } from "@/components/minas/rules";
import { GameLobbyPage } from "@/components/roomkit/GameLobbyPage";
import type { FieldId } from "@/lib/minas/engine";

export default function MinasLobby() {
  const [field, setField] = useState<FieldId>("medium");
  return (
    <GameLobbyPage
      game="minas"
      blurb="O mesmo campo pra todo mundo, ao mesmo tempo. Limpe primeiro, e olhe onde pisa!"
      rules={MINAS_RULES}
      bots={{
        counts: [1, 2, 3, 4, 5],
        initial: 2,
        hints: { easy: "Cava devagar e tropeça de vez em quando", medium: "Ritmo de quem já conhece a roça", hard: "Quase não para, e raramente pisa em mina" },
        extra: <FieldChoice value={field} onChange={setField} />,
        query: `&field=${field}`,
      }}
    />
  );
}
