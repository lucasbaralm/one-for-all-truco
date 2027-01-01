import TriviaRoom from "@/components/trivia/TriviaRoom";
import { parseBotsSetup } from "@/lib/trivia/setup";

type Search = { bots?: string; level?: string; themes?: string; count?: string; seconds?: string };

export default async function TriviaRoomPage({ params, searchParams }: { params: Promise<{ roomId: string }>; searchParams: Promise<Search> }) {
  const { roomId } = await params;
  // ?bots=3&level=hard&count=10 → "me against bots" room: the owner sets up and starts the match alone.
  const setup = parseBotsSetup(await searchParams);
  return (
    <div className="h-dvh flex flex-col p-4 pt-3 sm:pt-10 overflow-hidden">
      <TriviaRoom roomId={roomId.toUpperCase()} setup={setup} />
    </div>
  );
}
