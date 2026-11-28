"use client";

import { useEffect, useRef } from "react";
import type { CallPeer } from "@/lib/call/engine";

// The call sound: ONE <audio> per person who is sending audio. The video tiles are muted, so
// nobody is heard twice. (The browser only plays after a click on the page, and joining the call already is one.)

function PeerAudio({ stream, id }: { stream: MediaStream; id: string }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    void el.play().catch(() => undefined);
  }, [stream]);
  return <audio ref={ref} autoPlay data-call-audio={id} />;
}

export function CallAudio({ peers }: { peers: Record<string, CallPeer> }) {
  return (
    <>
      {Object.values(peers).map((p) => (p.stream ? <PeerAudio key={p.id} id={p.id} stream={p.stream} /> : null))}
    </>
  );
}
