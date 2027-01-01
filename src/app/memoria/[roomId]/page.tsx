import MemoriaRoom from "@/components/memoria/MemoriaRoom";
import { parseBotsSetup } from "@/lib/memoria/setup";

type Search = { bots?: string; level?: string; deck?: string; pairs?: string };

export default async function MemoriaRoomPage({ params, searchParams }: { params: Promise<{ roomId: string }>; searchParams: Promise<Search> }) {
  const { roomId } = await params;
  // ?bots=3&level=hard&deck=azulejos&pairs=18 → "me against bots" room: the owner sets up and starts the match alone.
  const setup = parseBotsSetup(await searchParams);
  return (
    <div className="h-dvh flex flex-col p-4 pt-3 sm:pt-10 overflow-hidden">
      <MemoriaRoom roomId={roomId.toUpperCase()} setup={setup} />
    </div>
  );
}
