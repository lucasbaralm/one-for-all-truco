// Headers for the writes only the room servers may do (the match_history rows). They use the project's SECRET key
// (SUPABASE_SERVICE_ROLE_KEY, a Worker secret): it bypasses RLS, so the public anon key no longer needs an INSERT
// policy on match_history and nobody can post fake results from a browser.
//
// Both Supabase key formats work: a legacy service_role JWT ("eyJ...") goes in `apikey` and `Authorization`; a new
// secret key ("sb_secret_...") is not a JWT and goes in `apikey` only (Supabase derives the role from it).
// Without the secret it falls back to the anon key and logs a warning once, so a deploy made before the secret is
// set doesn't break: those writes only work while the old public INSERT policy still exists.

export interface AdminEnv {
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

let warned = false;

export function serverWriteHeaders(env: AdminEnv): Record<string, string> {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    if (!warned) {
      warned = true;
      console.warn("SUPABASE_SERVICE_ROLE_KEY is not set: writing match_history with the anon key (fails once the public insert policy is gone)");
    }
    return { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}` };
  }
  return key.startsWith("eyJ") ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key };
}
