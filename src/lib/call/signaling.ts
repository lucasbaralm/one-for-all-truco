// Videocall signaling (WebRTC): the messages people exchange, INSIDE the room's WebSocket, to
// agree on the direct video and audio connection. The room server (party/game-room.ts) just delivers each message
// to the right person; the video and audio themselves do NOT go through it, they go straight from one browser to the other.
//
// Each pair of people has ONE connection, and whoever sends the offer is always the same side of the pair (the lower id): this way
// the two never offer at the same time. Whoever joins the call tells everyone with "hello"; whoever was already in it
// replies with a reply "hello" and the pair's connection is set up.

/** An ICE candidate as it travels over the network (the same format as RTCIceCandidateInit, without depending on DOM typings, the room server also imports this file). */
export interface IceCandidate {
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

export type CallSignal =
  /** I joined the call. `reply` = it is the reply to a "hello" I received (it is not replied to back). */
  | { kind: "hello"; reply?: boolean }
  | { kind: "offer"; sdp: string }
  | { kind: "answer"; sdp: string }
  /** A possible path for the connection (ICE candidate). */
  | { kind: "ice"; candidate: IceCandidate }
  /** I left the call. */
  | { kind: "bye" }
  /** Is my microphone / camera on? (video off becomes the avatar, instead of a black screen). */
  | { kind: "media"; mic: boolean; cam: boolean };

/** What arrives from the server: the sender (verified identity) and the signal. */
export interface RtcMessage {
  type: "rtc";
  from: string;
  signal: CallSignal;
}

/** An SDP with video and audio is about 5 KB; well past that, it is not an SDP. */
const MAX_SDP = 20_000;
const MAX_CANDIDATE = 2_000;

/** Who sends the offer in a pair: the lower id (the comparison is the same on both sides). */
export function isOfferer(me: string, peer: string): boolean {
  return me < peer;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Reads a signal that came from the network: returns a clean object (only the known fields) or null if it is no good. */
export function parseSignal(raw: unknown): CallSignal | null {
  if (!isRecord(raw) || typeof raw.kind !== "string") return null;
  switch (raw.kind) {
    case "hello":
      return raw.reply === true ? { kind: "hello", reply: true } : { kind: "hello" };
    case "bye":
      return { kind: "bye" };
    case "offer":
    case "answer":
      return typeof raw.sdp === "string" && raw.sdp.length > 0 && raw.sdp.length <= MAX_SDP ? { kind: raw.kind, sdp: raw.sdp } : null;
    case "media":
      return typeof raw.mic === "boolean" && typeof raw.cam === "boolean" ? { kind: "media", mic: raw.mic, cam: raw.cam } : null;
    case "ice": {
      const c = raw.candidate;
      if (!isRecord(c) || typeof c.candidate !== "string" || c.candidate.length > MAX_CANDIDATE) return null;
      const candidate: IceCandidate = { candidate: c.candidate };
      if (typeof c.sdpMid === "string" || c.sdpMid === null) candidate.sdpMid = c.sdpMid;
      if (typeof c.sdpMLineIndex === "number" || c.sdpMLineIndex === null) candidate.sdpMLineIndex = c.sdpMLineIndex;
      if (typeof c.usernameFragment === "string") candidate.usernameFragment = c.usernameFragment;
      return { kind: "ice", candidate };
    }
    default:
      return null;
  }
}

/** Reads the whole "rtc" message the server sent. */
export function parseRtcMessage(raw: unknown): RtcMessage | null {
  if (!isRecord(raw) || raw.type !== "rtc" || typeof raw.from !== "string" || !raw.from) return null;
  const signal = parseSignal(raw.signal);
  return signal ? { type: "rtc", from: raw.from, signal } : null;
}
