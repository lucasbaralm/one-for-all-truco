import RabiscoRoom from "@/components/rabisco/RabiscoRoom";

export default async function RabiscoRoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  return (
    <div className="h-dvh flex flex-col p-4 pt-3 sm:pt-10 overflow-hidden">
      <RabiscoRoom roomId={roomId.toUpperCase()} />
    </div>
  );
}
