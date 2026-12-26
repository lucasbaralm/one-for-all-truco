import type { RoomEntry } from "./rooms";

// Checks for "is the service up?" done by the BROWSER: this is what
// really matters (for example, opening the site over the local network with the room
// server host pointing to "localhost" doesn't work on the phone, and only the browser
// of whoever is playing notices that).

export type ServiceHealth = "checking" | "ok" | "down";

const TIMEOUT_MS = 4000;

const LOCAL_HOST = /^(localhost|127\.|\[::1\]|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;

/**
 * Host of the room servers (the PartyServer Worker): NEXT_PUBLIC_PARTY_HOST. The old name, from the
 * PartyKit days, still works while the variable isn't renamed in the environment (e.g. on Vercel).
 * Each read is literal so Next inlines the value in the browser.
 */
export function partyHost(): string | undefined {
  return process.env.NEXT_PUBLIC_PARTY_HOST || process.env.NEXT_PUBLIC_PARTYKIT_HOST || undefined;
}

export function partyBaseUrl(host = partyHost()): string | null {
  if (!host) return null;
  return `${LOCAL_HOST.test(host) ? "http" : "https"}://${host}`;
}

async function responds(url: string, init: RequestInit, isUp: (res: Response) => boolean): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
    return isUp(res);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The room server answers (any HTTP response, even 404) or not. Uses
 * `no-cors` because we only want to know if the server is up, not read anything,
 * so it doesn't depend on CORS on the server.
 */
export async function checkParty(): Promise<boolean> {
  const base = partyBaseUrl();
  if (!base) return false;
  return responds(`${base}/`, { mode: "no-cors" }, () => true);
}

/** Supabase answers the Auth health check (anything below 500 = up). */
export async function checkSupabase(): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url) return false;
  return responds(`${url}/auth/v1/health`, { headers: key ? { apikey: key } : {} }, (res) => res.status < 500);
}

// ── Waking a paused Supabase ────────────────────────────────────────────────
// When the site sees Supabase down, it asks the room server Worker to restore the project (POST /wake-supabase, see
// party/supabaseWake.ts) and shows the progress until Supabase answers again.

/** The Worker's answer (it never sends error details). */
export interface WakeReply {
  action: "skipped" | "none" | "restore_requested" | "error";
  status?: string;
}

/** What the screen shows: coming back, still pausing (a restore follows), or nothing we can do from here. */
export type WakePhase = "waking" | "pausing" | "unavailable";

// Project statuses that end with the project up again (a restore was requested or it is already starting).
const WAKING_STATUSES = new Set(["INACTIVE", "RESTORING", "COMING_UP", "RESTARTING", "ACTIVE_HEALTHY", "ACTIVE_UNHEALTHY", "UPGRADING", "RESIZING"]);
const PAUSING_STATUSES = new Set(["PAUSING", "GOING_DOWN"]);

export function wakePhase(reply: WakeReply | null): WakePhase {
  if (!reply) return "unavailable";
  if (reply.action === "restore_requested") return "waking";
  if (reply.action === "none" && reply.status) {
    if (WAKING_STATUSES.has(reply.status)) return "waking";
    if (PAUSING_STATUSES.has(reply.status)) return "pausing";
  }
  // no access token on the Worker, an API error, a failed restore, or the Worker reaches Supabase fine
  return "unavailable";
}

/** Asks the Worker to wake Supabase; null when the Worker can't be reached or answers badly. */
export async function requestSupabaseWake(): Promise<WakeReply | null> {
  const base = partyBaseUrl();
  if (!base) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(`${base}/wake-supabase`, { method: "POST", signal: controller.signal, cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as WakeReply;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** "45 s", "1 min 05 s": how long the screen has been waiting for Supabase to come back. */
export function elapsedLabel(ms: number): string {
  const secs = Math.max(0, Math.floor(ms / 1000));
  if (secs < 60) return `${secs} s`;
  return `${Math.floor(secs / 60)} min ${String(secs % 60).padStart(2, "0")} s`;
}

// ── Fodinha room status ─────────────────────────────────────────────────────

export interface FodinhaRoomStatus {
  exists: boolean;
  phase: string | null;
}

/**
 * Asks the Fodinha room server whether a room already has a game (GET /parties/main/<code>, see onRequest in
 * party/server.ts). Replaces reading the Supabase `rooms` table, which exposed every hand. null = no answer.
 */
export async function fodinhaRoomStatus(code: string): Promise<FodinhaRoomStatus | null> {
  const base = partyBaseUrl();
  if (!base) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/parties/main/${encodeURIComponent(code)}`, { signal: controller.signal, cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as FodinhaRoomStatus;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ── Live room list ──────────────────────────────────────────────────────────

/** The rooms with people in them right now (GET /rooms, party/directory.ts). Only for whoever is logged in. null = no answer. */
export async function fetchRooms(accessToken: string): Promise<RoomEntry[] | null> {
  const base = partyBaseUrl();
  if (!base) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/rooms`, { headers: { Authorization: `Bearer ${accessToken}` }, signal: controller.signal, cache: "no-store" });
    if (!res.ok) return null;
    return ((await res.json()) as { rooms: RoomEntry[] }).rooms;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
