import ConchavoRoom from "@/components/conchavo/ConchavoRoom";
import { parseBotsSetup } from "@/lib/conchavo/setup";

export default async function ConchavoRoomPage({
  params,
  searchParams,
}: {
  params: Promise<{ roomId: string }>;
  searchParams: Promise<{ bots?: string; level?: string }>;
}) {
  const { roomId } = await params;
  // ?bots=3&level=hard → "me against bots" room: the owner sets up and starts the match alone.
  const setup = parseBotsSetup(await searchParams);
  return (
    <div className="flex h-dvh flex-col overflow-hidden px-3 pb-3 pt-3 sm:px-4 sm:pb-4 sm:pt-10">
      <ConchavoRoom roomId={roomId.toUpperCase()} setup={setup} />
    </div>
  );
}
