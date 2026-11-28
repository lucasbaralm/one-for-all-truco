import AdedonhaRoom from "@/components/adedonha/AdedonhaRoom";

export default async function AdedonhaRoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  return (
    <div className="h-dvh flex flex-col p-4 pt-3 sm:pt-10 overflow-hidden">
      <AdedonhaRoom roomId={roomId.toUpperCase()} />
    </div>
  );
}
