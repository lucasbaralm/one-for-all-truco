// Servers that help WebRTC find the path between two people:
//  • STUN: only says "your public address is this", free, and it solves most home networks;
//  • TURN: RELAYS the video when a direct connection is impossible (4G, corporate Wi-Fi, strict NAT). It costs
//    bandwidth, so it requires credentials, and the credential never goes to the browser "ready-made": the /api/turn route generates a
//    temporary one per person from secrets that only the server knows.
//
// Two ways to configure TURN (Next environment variables, server only):
//  • Cloudflare Realtime TURN: CLOUDFLARE_TURN_KEY_ID + CLOUDFLARE_TURN_API_TOKEN (24 h credentials per person);
//  • any TURN (your own coturn, Metered, Twilio...): TURN_URLS (comma-separated) + TURN_USERNAME + TURN_CREDENTIAL.
// With neither, the call uses STUN only: it works for most, and a minority of pairs do not connect.

export interface IceEnv {
  CLOUDFLARE_TURN_KEY_ID?: string;
  CLOUDFLARE_TURN_API_TOKEN?: string;
  TURN_URLS?: string;
  TURN_USERNAME?: string;
  TURN_CREDENTIAL?: string;
}

export interface IceResult {
  iceServers: RTCIceServer[];
  /** TURN is configured (the call crosses networks that STUN alone cannot cross). */
  relay: boolean;
}

export const STUN_SERVERS: RTCIceServer[] = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];

/** Validity of the temporary Cloudflare credentials (seconds): a game night fits comfortably. */
export const CLOUDFLARE_TTL_S = 86_400;
const CLOUDFLARE_TIMEOUT_MS = 4000;

const urlsOf = (server: RTCIceServer): string[] => (Array.isArray(server.urls) ? server.urls : [server.urls]);
const isRelay = (server: RTCIceServer) => urlsOf(server).some((u) => /^turns?:/i.test(u));

async function fromCloudflare(env: IceEnv, fetchFn: typeof fetch): Promise<RTCIceServer[] | null> {
  const { CLOUDFLARE_TURN_KEY_ID: keyId, CLOUDFLARE_TURN_API_TOKEN: token } = env;
  if (!keyId || !token) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CLOUDFLARE_TIMEOUT_MS);
  try {
    const res = await fetchFn(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: CLOUDFLARE_TTL_S }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { iceServers?: RTCIceServer | RTCIceServer[] };
    // The response already came as a list; old versions of the API returned a single object.
    const list = Array.isArray(body.iceServers) ? body.iceServers : body.iceServers ? [body.iceServers] : [];
    const servers = list.filter((s) => s && urlsOf(s).length > 0);
    return servers.some(isRelay) ? servers : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function fromEnv(env: IceEnv): RTCIceServer[] | null {
  const urls = (env.TURN_URLS ?? "")
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);
  if (urls.length === 0 || !env.TURN_USERNAME || !env.TURN_CREDENTIAL) return null;
  return [{ urls, username: env.TURN_USERNAME, credential: env.TURN_CREDENTIAL }];
}

/** Builds the server list for the call. Never fails: if TURN does not respond, the call falls back to STUN. */
export async function buildIceServers(env: IceEnv, fetchFn: typeof fetch = fetch): Promise<IceResult> {
  const turn = (await fromCloudflare(env, fetchFn)) ?? fromEnv(env);
  if (!turn) return { iceServers: STUN_SERVERS, relay: false };
  return { iceServers: [...STUN_SERVERS, ...turn], relay: true };
}
