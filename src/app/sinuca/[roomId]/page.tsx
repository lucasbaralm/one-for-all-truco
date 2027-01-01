import SinucaRoom from "@/components/sinuca/SinucaRoom";
import { parseSetup } from "@/lib/sinuca/setup";

type Search = { bots?: string; level?: string };

export default async function SinucaRoomPage({ params, searchParams }: { params: Promise<{ roomId: string }>; searchParams: Promise<Search> }) {
  const { roomId } = await params;
  // ?bots=1&level=hard → "me against bots" room: the owner sets up and starts the match alone.
  const setup = parseSetup(await searchParams);
  return (
    <div className="h-dvh flex flex-col p-4 pt-3 sm:pt-10 overflow-hidden">
      <SinucaRoom roomId={roomId.toUpperCase()} setup={setup} />
    </div>
  );
}
