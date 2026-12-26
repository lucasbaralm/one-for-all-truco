// Who is the owner of a Supabase access token, asked to Supabase's own auth API (avoids storing the JWT secret here).
// Used by the room servers (every connection) and by the room directory (the home page list).

export interface AuthEnv {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
}

// How long to wait for Supabase to answer on the login check. Must be shorter
// than the time the browser waits for the connection to open (4s in partysocket),
// otherwise it gives up before receiving the reason for the close.
const AUTH_TIMEOUT_MS = 3000;

export type AuthResult = { username: string } | { error: "invalid" | "unavailable" };

/**
 * "invalid" = Supabase answered and the token is not valid; "unavailable" = it
 * wasn't possible to talk to Supabase (the client shows a different warning).
 */
export async function userOfToken(env: AuthEnv, token: string | null): Promise<AuthResult> {
  if (!token) return { error: "invalid" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
  try {
    const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: env.SUPABASE_ANON_KEY },
      signal: controller.signal,
    });
    if (res.status >= 500) return { error: "unavailable" };
    if (!res.ok) return { error: "invalid" };
    const user = (await res.json()) as { user_metadata?: { username?: string } };
    const username = user.user_metadata?.username;
    return username ? { username } : { error: "invalid" };
  } catch {
    return { error: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}
