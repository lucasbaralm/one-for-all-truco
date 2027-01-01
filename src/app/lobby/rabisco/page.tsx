import { RULES } from "@/components/rabisco/rules";
import { GameLobbyPage } from "@/components/roomkit/GameLobbyPage";

export default function RabiscoLobby() {
  return <GameLobbyPage game="rabisco" blurb="Um desenha, os outros correm para adivinhar o que é." rules={RULES} />;
}
