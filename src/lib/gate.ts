// The site gate (src/proxy.ts + src/app/api/gate/route.ts). The cookie used to be just "1", which anyone could set
// by hand to skip the password. Now it holds an HMAC of a fixed label keyed by the gate secret: it can't be made
// without the secret, and changing the password logs everybody out of the gate.
// Web Crypto only, so it runs the same in the proxy, the route and the tests.

export const GATE_COOKIE = "fodinha_gate";
const LABEL = "fodinha-gate-v1";

/** The secret that signs the cookie: SITE_GATE_SECRET if set, otherwise the gate password itself. */
export function gateSecret(env: Record<string, string | undefined> = process.env): string | undefined {
  return env.SITE_GATE_SECRET || env.SITE_GATE_PASSWORD || undefined;
}

/** The cookie value for this secret (hex HMAC-SHA-256 of a fixed label). */
export async function gateToken(secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(LABEL));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compares without stopping at the first different character (no timing hint about how much matched). */
export function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function isValidGateCookie(value: string | undefined, secret: string | undefined): Promise<boolean> {
  if (!value || !secret) return false;
  return sameString(value, await gateToken(secret));
}
