import MinasRoom from "@/components/minas/MinasRoom";
import { parseBotsSetup } from "@/lib/minas/setup";

export default async function MinasRoomPage({
  params,
  searchParams,
}: {
  params: Promise<{ roomId: string }>;
  searchParams: Promise<{ bots?: string; level?: string; field?: string }>;
}) {
  const { roomId } = await params;
  // ?bots=2&level=hard&field=large → "me against bots" room: the owner sets up and starts the match alone.
  const setup = parseBotsSetup(await searchParams);
  return (
    // Thin sides on phones: the "Fazenda" is 16 squares wide.
    <div className="flex h-dvh flex-col overflow-hidden px-2 pb-3 pt-3 sm:px-4 sm:pb-4 sm:pt-10">
      <MinasRoom roomId={roomId.toUpperCase()} setup={setup} />
    </div>
  );
}
