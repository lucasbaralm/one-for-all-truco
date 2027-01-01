import MinigolfeRoom from "@/components/minigolfe/MinigolfeRoom";
import { parseSetup } from "@/lib/minigolfe/setup";

type Search = { bots?: string; level?: string; holes?: string };

export default async function MinigolfeRoomPage({ params, searchParams }: { params: Promise<{ roomId: string }>; searchParams: Promise<Search> }) {
  const { roomId } = await params;
  // ?bots=3&level=hard&holes=3 → "me against the bots" room: the owner sets up and starts the match alone.
  const setup = parseSetup(await searchParams);
  return (
    <div className="flex h-dvh flex-col overflow-hidden p-4 pt-3 sm:pt-10">
      <MinigolfeRoom roomId={roomId.toUpperCase()} setup={setup} />
    </div>
  );
}
