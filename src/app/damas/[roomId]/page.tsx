import DamasRoom from "@/components/damas/DamasRoom";
import { parseBotsSetup } from "@/lib/damas/setup";

export default async function DamasRoomPage({ params, searchParams }: { params: Promise<{ roomId: string }>; searchParams: Promise<{ bots?: string; level?: string }> }) {
  const { roomId } = await params;
  // ?bots=1&level=hard → "me against the bot" room: the owner sets up and starts the match alone.
  const setup = parseBotsSetup(await searchParams);
  return (
    <div className="flex h-dvh flex-col overflow-hidden p-4 pt-3 sm:pt-10">
      <DamasRoom roomId={decodeURIComponent(roomId).toUpperCase()} setup={setup} />
    </div>
  );
}
