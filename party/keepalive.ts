// Keeps the Supabase project awake. The free plan PAUSES the project after a week without activity (and nothing
// on the site hits Supabase while nobody is playing), so the Worker does a minimal read once a day:
// a Cron Trigger in wrangler.jsonc, called by the `scheduled` handler of worker/index.ts.
//
// The read is ONE row of the `rooms` table with the anon key: the same read the Fodinha server already does (party/server.ts),
// so the permission exists. If Supabase answers with an error (project already paused, key rotated...), it throws: Cloudflare
// shows the run as a failure in the Worker logs, which is the warning.

export interface KeepAliveEnv {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
}

const TIMEOUT_MS = 15_000;

export async function keepSupabaseAwake(env: KeepAliveEnv, doFetch: typeof fetch = fetch): Promise<void> {
  const res = await doFetch(`${env.SUPABASE_URL}/rest/v1/rooms?select=id&limit=1`, {
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  await res.text(); // consumes the body: the request only truly finishes after that
  if (!res.ok) throw new Error(`Supabase keep-alive: HTTP ${res.status}`);
  console.log(`Supabase keep-alive ok (HTTP ${res.status})`);
}
