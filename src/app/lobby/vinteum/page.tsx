"use client";

import { useState } from "react";
import { GameLobbyPage } from "@/components/roomkit/GameLobbyPage";
import { Choice } from "@/components/roomkit/SeatLobby";
import { VINTEUM_RULES } from "@/components/vinteum/rules";
import { ROUND_CHOICES } from "@/lib/vinteum/engine";
import { DEFAULT_ROUNDS, MAX_BOTS } from "@/lib/vinteum/setup";

export default function VinteumLobby() {
  const [rounds, setRounds] = useState<number>(DEFAULT_ROUNDS);
  return (
    <GameLobbyPage
      game="vinteum"
      blurb="Chegue perto de 21 sem estourar e ganhe da banca. As fichas são de brincadeira: só valem na partida."
      rules={VINTEUM_RULES}
      bots={{
        counts: Array.from({ length: MAX_BOTS }, (_, i) => i + 1),
        initial: 3,
        hints: {
          easy: "Aposta no impulso e fica nervoso perto do 15",
          medium: "Olha a carta da banca antes de pedir mais uma",
          hard: "Olha a carta da banca e sabe a hora de dobrar",
        },
        extra: <Choice label="Partida" options={ROUND_CHOICES.map((n) => ({ value: n as number, label: `${n} rodadas` }))} value={rounds} onChange={setRounds} />,
        query: `&rounds=${rounds}`,
      }}
    />
  );
}
