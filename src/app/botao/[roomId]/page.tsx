import BotaoRoom from "@/components/botao/BotaoRoom";
import { parseSetup } from "@/lib/botao/setup";

type Search = { bots?: string; level?: string; goals?: string };

export default async function BotaoRoomPage({ params, searchParams }: { params: Promise<{ roomId: string }>; searchParams: Promise<Search> }) {
  const { roomId } = await params;
  // ?bots=1&level=hard&goals=3 → "me against the bot" room: the owner sets up and starts the match alone.
  const setup = parseSetup(await searchParams);
  return (
    <div className="flex h-dvh flex-col overflow-hidden p-4 pt-3 sm:pt-10">
      <BotaoRoom roomId={roomId.toUpperCase()} setup={setup} />
    </div>
  );
}
