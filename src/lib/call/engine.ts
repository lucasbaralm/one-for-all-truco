// The videocall engine: one WebRTC connection per pair of people (mesh), set up by the
// signaling messages (signaling.ts). It is plain TypeScript, no React, so the handshake can be tested with
// fake connections; the hook (useCall.ts) handles the camera, the state and the screen.
//
// Handshake of a pair (me = A, the other = B, A has the lower id and so is the one who offers):
//   whoever JOINS the call sends "hello" to everyone; whoever was already in it replies "hello (reply)", creates the connection
//   with the person and, if it is the offering side, sends the offer. There is no reply to a reply "hello" (no
//   ping-pong). If both join at the same time, each receives the other's "hello", creates the connection ONCE and only
//   the lower-id side offers (`created` guarantees nobody offers twice).
//   Whoever reloads the page sends "hello" again: the other side throws away the old connection and rebuilds.

import { videoBitrate } from "./bitrate";
import { CallSignal, IceCandidate, isOfferer } from "./signaling";

export type PeerLink = "connecting" | "connected" | "failed";

export interface CallPeer {
  id: string;
  /** What the person is sending (video + audio); null until the first chunk arrives. */
  stream: MediaStream | null;
  /** They said the microphone / camera are on (video off becomes an avatar, not a black screen). */
  mic: boolean;
  cam: boolean;
  link: PeerLink;
}

export interface EngineOptions {
  /** My id (read on each use: the identity may arrive later). */
  me: () => string;
  send: (to: string, signal: CallSignal) => void;
  /** Called on every change, with a copy of the state of all peers. */
  onPeers: (peers: Record<string, CallPeer>) => void;
  /** Connection factory (tests swap in a fake one). */
  connect?: (config: RTCConfiguration) => RTCPeerConnection;
}

const blank = (id: string): CallPeer => ({ id, stream: null, mic: true, cam: true, link: "connecting" });

export class CallEngine {
  joined = false;
  private readonly pcs = new Map<string, RTCPeerConnection>();
  private readonly pendingIce = new Map<string, IceCandidate[]>();
  private readonly streams = new Map<string, MediaStream>();
  private peers: Record<string, CallPeer> = {};
  private local: MediaStream | null = null;
  private iceServers: RTCIceServer[] = [];
  private highQuality = false;
  private media = { mic: true, cam: true };

  private opts: EngineOptions;

  constructor(opts: EngineOptions) {
    this.opts = opts;
  }

  /** Changes who I am and how a signal is sent (the hook wires this on every render, after the props exist). */
  bind(me: () => string, send: EngineOptions["send"]) {
    this.opts = { ...this.opts, me, send };
  }

  // ── what the screen configures ───────────────────────────────────────────

  setIceServers(servers: RTCIceServer[]) {
    this.iceServers = servers;
  }

  /** What I send (null = just watching). Applies to connections created from now on. */
  setLocal(stream: MediaStream | null) {
    this.local = stream;
    for (const track of stream?.getVideoTracks() ?? []) (track as MediaStreamTrack & { contentHint?: string }).contentHint = "motion";
  }

  /** I am the one doing the mime now: the video goes out at higher quality. */
  setQuality(highQuality: boolean) {
    if (this.highQuality === highQuality) return;
    this.highQuality = highQuality;
    this.applyAll();
  }

  /** My microphone / my camera are (really) on: tells the others. */
  setMedia(mic: boolean, cam: boolean) {
    if (this.media.mic === mic && this.media.cam === cam) return;
    this.media = { mic, cam };
    if (this.joined) for (const id of this.pcs.keys()) this.sendMedia(id);
  }

  // ── joining and leaving ──────────────────────────────────────────────────

  /** I joined the call (the camera is ready): calls everyone at the table. */
  join(peers: string[]) {
    this.joined = true;
    for (const id of peers) this.opts.send(id, { kind: "hello" });
  }

  /** I left the call: tells the table (also those without a connection to me, who may have started one) and closes everything. */
  leave(peers: string[]) {
    if (!this.joined) return;
    for (const id of new Set([...peers, ...this.pcs.keys()])) this.opts.send(id, { kind: "bye" });
    this.joined = false;
    for (const id of [...this.pcs.keys()]) this.drop(id);
    this.peers = {};
    this.emit();
  }

  /** Whoever left the table loses the connection. */
  syncPeers(ids: string[]) {
    const present = new Set(ids);
    let changed = false;
    for (const id of [...this.pcs.keys()]) {
      if (present.has(id)) continue;
      this.drop(id);
      delete this.peers[id];
      changed = true;
    }
    if (changed) this.emit();
  }

  // ── what arrives ─────────────────────────────────────────────────────────

  async handle(from: string, signal: CallSignal): Promise<void> {
    if (!this.joined || from === this.opts.me()) return;
    try {
      switch (signal.kind) {
        case "hello": {
          if (!signal.reply) {
            // The person (re)joined: the old connection with them is no longer valid.
            this.drop(from);
            this.ensure(from);
            this.opts.send(from, { kind: "hello", reply: true });
            this.sendMedia(from);
            await this.offerIfOfferer(from);
          } else {
            const { created } = this.ensure(from);
            this.sendMedia(from);
            if (created) await this.offerIfOfferer(from);
          }
          return;
        }
        case "offer": {
          const { pc } = this.ensure(from);
          // Both ends offered at the same time (it should not happen): whoever offers by rule keeps theirs.
          if (pc.signalingState !== "stable" && isOfferer(this.opts.me(), from)) return;
          await pc.setRemoteDescription({ type: "offer", sdp: signal.sdp });
          if (this.pcs.get(from) !== pc) return;
          await this.flushIce(from, pc);
          const answer = await pc.createAnswer();
          if (this.pcs.get(from) !== pc) return;
          await pc.setLocalDescription(answer);
          this.opts.send(from, { kind: "answer", sdp: answer.sdp ?? "" });
          return;
        }
        case "answer": {
          const pc = this.pcs.get(from);
          if (!pc || pc.signalingState !== "have-local-offer") return;
          await pc.setRemoteDescription({ type: "answer", sdp: signal.sdp });
          if (this.pcs.get(from) === pc) await this.flushIce(from, pc);
          return;
        }
        case "ice": {
          const pc = this.pcs.get(from);
          if (pc?.remoteDescription) await pc.addIceCandidate(signal.candidate).catch(() => undefined);
          else this.pendingIce.set(from, [...(this.pendingIce.get(from) ?? []), signal.candidate]);
          return;
        }
        case "bye":
          if (this.pcs.has(from)) {
            this.drop(from);
            delete this.peers[from];
            this.emit();
          }
          return;
        case "media":
          if (this.peers[from]) this.patch(from, { mic: signal.mic, cam: signal.cam });
          return;
      }
    } catch {
      if (this.pcs.has(from)) this.patch(from, { link: "failed" });
    }
  }

  /** Closes everything without telling anyone (the page is going away). */
  dispose() {
    this.joined = false;
    for (const id of [...this.pcs.keys()]) this.drop(id);
    this.peers = {};
  }

  // ── connections ──────────────────────────────────────────────────────────

  private ensure(id: string): { pc: RTCPeerConnection; created: boolean } {
    const existing = this.pcs.get(id);
    if (existing) return { pc: existing, created: false };

    const config: RTCConfiguration = { iceServers: this.iceServers };
    const pc = this.opts.connect ? this.opts.connect(config) : new RTCPeerConnection(config);
    // Can always RECEIVE video and audio, even without a camera: whoever is just watching sees the mime.
    for (const kind of ["audio", "video"] as const) {
      const track = this.local?.getTracks().find((t) => t.kind === kind);
      if (track && this.local) pc.addTrack(track, this.local);
      else pc.addTransceiver(kind, { direction: "recvonly" });
    }
    pc.onicecandidate = (e) => {
      if (e.candidate && this.pcs.get(id) === pc) this.opts.send(id, { kind: "ice", candidate: e.candidate.toJSON() });
    };
    pc.ontrack = (e) => {
      if (this.pcs.get(id) !== pc) return;
      const stream = e.streams[0] ?? this.streams.get(id) ?? new MediaStream();
      if (!stream.getTracks().some((t) => t.id === e.track.id)) stream.addTrack(e.track);
      this.streams.set(id, stream);
      this.patch(id, { stream });
    };
    pc.onconnectionstatechange = () => {
      if (this.pcs.get(id) !== pc) return;
      const state = pc.connectionState;
      this.patch(id, { link: state === "connected" ? "connected" : state === "failed" || state === "closed" ? "failed" : "connecting" });
      if (state === "connected") this.applyAll();
      // Dropped for good: the offering side tries to find another path.
      else if (state === "failed" && isOfferer(this.opts.me(), id)) void this.offer(id, true);
    };
    this.pcs.set(id, pc);
    this.patch(id, blank(id));
    return { pc, created: true };
  }

  private drop(id: string) {
    const pc = this.pcs.get(id);
    this.pcs.delete(id);
    this.pendingIce.delete(id);
    this.streams.delete(id);
    if (!pc) return;
    pc.onicecandidate = null;
    pc.ontrack = null;
    pc.onconnectionstatechange = null;
    pc.close();
    // the upload budget is split among the connections that REMAIN
    this.applyAll();
  }

  private async offerIfOfferer(id: string) {
    if (isOfferer(this.opts.me(), id)) await this.offer(id, false);
  }

  private async offer(id: string, iceRestart: boolean) {
    const pc = this.pcs.get(id);
    if (!pc) return;
    try {
      const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
      if (this.pcs.get(id) !== pc) return;
      await pc.setLocalDescription(offer);
      this.opts.send(id, { kind: "offer", sdp: offer.sdp ?? "" });
    } catch {
      if (this.pcs.get(id) === pc) this.patch(id, { link: "failed" });
    }
  }

  private async flushIce(id: string, pc: RTCPeerConnection) {
    const queued = this.pendingIce.get(id) ?? [];
    this.pendingIce.delete(id);
    for (const candidate of queued) await pc.addIceCandidate(candidate).catch(() => undefined);
  }

  private sendMedia(id: string) {
    this.opts.send(id, { kind: "media", mic: this.media.mic, cam: this.media.cam });
  }

  /** The upload budget is split among the connections: when the table fills or empties, ALL those already up adjust. */
  private applyAll() {
    for (const pc of this.pcs.values()) if (pc.connectionState === "connected") this.applyBitrate(pc);
  }

  /** Video ceiling that I send, split among the connections I maintain. */
  private applyBitrate(pc: RTCPeerConnection) {
    const bitrate = videoBitrate(this.highQuality, this.pcs.size);
    for (const sender of pc.getSenders()) {
      if (sender.track?.kind !== "video") continue;
      try {
        const params = sender.getParameters();
        if (!params.encodings || params.encodings.length === 0) params.encodings = [{}];
        params.encodings[0].maxBitrate = bitrate;
        void sender.setParameters(params).catch(() => undefined);
      } catch {
        // some browsers only accept after negotiating; the next change tries again
      }
    }
  }

  private patch(id: string, partial: Partial<CallPeer>) {
    this.peers[id] = { ...(this.peers[id] ?? blank(id)), ...partial };
    this.emit();
  }

  private emit() {
    this.opts.onPeers({ ...this.peers });
  }
}
