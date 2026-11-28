import DominoRoom from "@/components/domino/DominoRoom";
import { parseBotsSetup } from "@/lib/domino/setup";

type Search = { bots?: string; level?: string; target?: string };

export default async function DominoRoomPage({
  params,
  searchParams,
}: {
  params: Promise<{ roomId: string }>;
  searchParams: Promise<Search>;
}) {
  const { roomId } = await params;
  // ?bots=3&level=hard&target=6 → "me against bots" room: the owner sets up and starts the match alone.
  const setup = parseBotsSetup(await searchParams);
  return (
    <div className="h-dvh flex flex-col p-4 pt-3 sm:pt-10 overflow-hidden">
      <DominoRoom roomId={roomId.toUpperCase()} setup={setup} />
    </div>
  );
}
