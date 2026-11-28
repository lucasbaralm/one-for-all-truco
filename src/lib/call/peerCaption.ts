// What to write under a call participant's avatar while there is no video of them on screen.

import type { CallPeer } from "./engine";

/** undefined = has video, needs no caption. `peer` undefined = the person is not in the call. */
export function peerCaption(peer: CallPeer | undefined): string | undefined {
  if (!peer) return "fora da chamada";
  if (peer.link === "failed") return "sem conexão";
  if (peer.cam === false) return "câmera desligada";
  if (peer.stream) return undefined;
  // Connected but no video arrived: someone who joined just watching (no camera or with it blocked).
  return peer.link === "connected" ? "só assiste" : "conectando…";
}
