// How much video each person sends. The call is a mesh (everyone sends their video to ALL the others), so
// the upload of whoever sends grows with the table size. What matters for the game is seeing the mime: whoever does the mime
// sends at higher quality, the others send just a "thumbnail" so the group can see each other.

/** How much upload (bits/s, in total) each role splits among the connections. */
const BUDGET = { mimer: 4_000_000, other: 900_000 } as const;
/** Per-connection limits (bits/s). */
const LIMITS = { mimer: { min: 250_000, max: 1_200_000 }, other: { min: 60_000, max: 300_000 } } as const;

/** Video ceiling (bits/s) for each of the `outgoing` connections that I maintain. */
export function videoBitrate(highQuality: boolean, outgoing: number): number {
  const role = highQuality ? "mimer" : "other";
  const per = Math.floor(BUDGET[role] / Math.max(1, outgoing));
  return Math.min(LIMITS[role].max, Math.max(LIMITS[role].min, per));
}

/** Resolution and frames per second requested from the camera (the mime calls for motion, not sharpness). */
export const VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  width: { ideal: 640, max: 1280 },
  height: { ideal: 480, max: 720 },
  frameRate: { ideal: 24, max: 30 },
  facingMode: "user",
};

export const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};
