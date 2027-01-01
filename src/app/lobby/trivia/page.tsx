"use client";

import { useState } from "react";
import { GameLobbyPage } from "@/components/roomkit/GameLobbyPage";
import { TriviaSettings } from "@/components/trivia/TriviaSettings";
import { TRIVIA_RULES } from "@/components/trivia/rules";
import { DEFAULT_SETTINGS, MAX_BOTS, settingsQuery } from "@/lib/trivia/setup";

export default function TriviaLobby() {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  return (
    <GameLobbyPage
      game="trivia"
      blurb="Quatro alternativas e o tempo correndo: quem acerta mais rápido ganha mais pontos."
      rules={TRIVIA_RULES}
      bots={{
        counts: Array.from({ length: MAX_BOTS }, (_, i) => i + 1),
        initial: 3,
        hints: {
          easy: "Chuta bastante e demora pra decidir",
          medium: "Sabe o básico, mas tropeça nas difíceis",
          hard: "Estudou pra prova: acerta quase tudo, e rápido",
        },
        extra: <TriviaSettings value={settings} onChange={(change) => setSettings({ ...settings, ...change })} />,
        query: settingsQuery(settings),
      }}
    />
  );
}
