// Keeps the Supabase project awake. The free plan PAUSES a project that gets no "user database activity" for a week
// (and nothing on the site touches Supabase while nobody is playing), so a Cron Trigger in wrangler.jsonc calls this
// once a day through the `scheduled` handler of worker/index.ts.
//
// It WRITES instead of only reading: Supabase decides on real database activity, and its staff suggest a small write
// such as bumping a timestamp. `keepalive()` is a Postgres function installed by db-setup.js that upserts the single row
// of the `keepalive` table. The anon key may only call that function (the table has RLS on and no policies).
//
// If the function isn't installed yet (PostgREST answers 404), it falls back to reading one row of `rooms` (the read the
// Fodinha server already does) and logs a warning. Any other error throws, so Cloudflare shows the run as a failure in
// the Worker logs, which is the alarm. Nothing here can wake a project that is ALREADY paused: that one has to be
// restored in the Supabase dashboard.

export interface KeepAliveEnv {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
}

const TIMEOUT_MS = 15_000;

export async function keepSupabaseAwake(env: KeepAliveEnv, doFetch: typeof fetch = fetch): Promise<void> {
  const auth = { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}` };

  const beat = await doFetch(`${env.SUPABASE_URL}/rest/v1/rpc/keepalive`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const beatBody = await beat.text(); // consumes the body: the request only truly finishes after that
  if (beat.ok) {
    console.log(`Supabase keep-alive ok: heartbeat written at ${beatBody}`);
    return;
  }
  if (beat.status !== 404) throw new Error(`Supabase keep-alive: HTTP ${beat.status}`);

  // keepalive() is missing: the database setup hasn't been run on this project yet.
  console.warn("Supabase keep-alive: the keepalive() function is not installed (run `node db-setup.js`); falling back to a read");
  const res = await doFetch(`${env.SUPABASE_URL}/rest/v1/rooms?select=id&limit=1`, {
    headers: auth,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  await res.text();
  if (!res.ok) throw new Error(`Supabase keep-alive: HTTP ${res.status}`);
  console.log(`Supabase keep-alive ok (read only, HTTP ${res.status})`);
}
