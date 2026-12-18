import CaraRoom from "@/components/cara/CaraRoom";
import { isDeck } from "@/lib/cara/catalog";

export default async function CaraRoomPage({ params, searchParams }: { params: Promise<{ roomId: string }>; searchParams: Promise<{ deck?: string | string[] }> }) {
  const { roomId } = await params;
  const { deck } = await searchParams;
  // ?deck=anime from the menu: the room's host starts with that deck picked.
  const initialDeck = typeof deck === "string" && isDeck(deck) ? deck : undefined;
  return (
    <div className="h-dvh flex flex-col p-3 pt-3 sm:p-4 sm:pt-6 overflow-hidden">
      <CaraRoom roomId={roomId.toUpperCase()} deck={initialDeck} />
    </div>
  );
}
