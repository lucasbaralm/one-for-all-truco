import VinteumRoom from "@/components/vinteum/VinteumRoom";
import { parseBotsSetup } from "@/lib/vinteum/setup";

type Search = { bots?: string; level?: string; rounds?: string };

export default async function VinteumRoomPage({ params, searchParams }: { params: Promise<{ roomId: string }>; searchParams: Promise<Search> }) {
  const { roomId } = await params;
  // ?bots=3&level=hard&rounds=8 → "me against bots" room: the owner sets up and starts the match alone.
  const setup = parseBotsSetup(await searchParams);
  return (
    <div className="h-dvh flex flex-col p-4 pt-3 sm:pt-10 overflow-hidden">
      <VinteumRoom roomId={roomId.toUpperCase()} setup={setup} />
    </div>
  );
}
