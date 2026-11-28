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
