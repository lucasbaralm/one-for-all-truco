import { GameLobbyPage } from "@/components/roomkit/GameLobbyPage";
import { SINUCA_RULES } from "@/components/sinuca/rules";

export default function SinucaLobby() {
  return (
    <GameLobbyPage
      game="sinuca"
      blurb="Bola 8, um contra um ou em duplas: mate as suas, deixe a 8 por último e não derrube a branca."
      rules={SINUCA_RULES}
      bots={{
        counts: [1, 3],
        initial: 1,
        hints: { easy: "Treme bastante na hora de tacar", medium: "Mata as fáceis e erra algumas", hard: "Mira bem e já pensa na próxima bola" },
      }}
    />
  );
}
