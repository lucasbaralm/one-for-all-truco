// Wakes a PAUSED Supabase project. The free plan pauses a project after a week without database activity, and the
// daily keep-alive (party/keepalive.ts) cannot wake one that is already paused: only a "restore" does, through the
// Supabase Management API. This runs when someone hits Supabase while it is down:
//   • the site's health check (src/components/ServiceStatus.tsx) calls POST /wake-supabase on the Worker;
//   • a room that can't reach Supabase to check a login (party/game-room.ts, party/server.ts);
//   • the daily cron when the heartbeat fails (worker/index.ts).
//
// It needs SUPABASE_ACCESS_TOKEN: a personal access token scoped to this one project with only the
// "Project Settings: Read-write" permission (`npx wrangler secret put SUPABASE_ACCESS_TOKEN`). Without it, it does nothing.
//
// Cheap and safe to call often (the site polls it every few seconds while Supabase is down, to show progress): it first
// checks that Supabase is really unreachable, then reads the project status (cached for STATUS_CACHE_MS), and only calls
// restore when the status is INACTIVE (paused), at most once per RESTORE_THROTTLE_MS per Worker instance. So a crowd of
// visitors doesn't turn into a crowd of Management API calls.

export interface WakeEnv {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_ACCESS_TOKEN?: string;
  /** Optional: the project ref, when SUPABASE_URL is a custom domain (normally it is read from the URL). */
  SUPABASE_PROJECT_REF?: string;
}

export type WakeResult =
  | { action: "skipped"; reason: "no_token" | "no_ref" }
  | { action: "none"; reason: "reachable" }
  | { action: "none"; status: string }
  | { action: "restore_requested"; status: "INACTIVE" }
  | { action: "error"; message: string };

const MANAGEMENT_API = "https://api.supabase.com/v1";
const TIMEOUT_MS = 6000;
/** Reading the project status again within this window reuses the last answer. */
export const STATUS_CACHE_MS = 15_000;
/** A restore is requested at most once per this window (per Worker instance). */
export const RESTORE_THROTTLE_MS = 5 * 60_000;

let lastRestore = Number.NEGATIVE_INFINITY;
let cachedStatus: { at: number; status: string } | null = null;

/** Tests only: forget the last restore and the cached status. */
export function resetWakeThrottle() {
  lastRestore = Number.NEGATIVE_INFINITY;
  cachedStatus = null;
}

/** The project ref is the first label of `https://<ref>.supabase.co`. */
export function projectRef(env: Pick<WakeEnv, "SUPABASE_URL" | "SUPABASE_PROJECT_REF">): string | null {
  if (env.SUPABASE_PROJECT_REF) return env.SUPABASE_PROJECT_REF;
  try {
    const host = new URL(env.SUPABASE_URL).hostname;
    const m = /^([a-z0-9]+)\.supabase\.(co|in)$/.exec(host);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

export async function wakeSupabase(
  env: WakeEnv,
  { doFetch = fetch, now = Date.now(), force = false }: { doFetch?: typeof fetch; now?: number; force?: boolean } = {}
): Promise<WakeResult> {
  const token = env.SUPABASE_ACCESS_TOKEN;
  if (!token) return { action: "skipped", reason: "no_token" };
  const ref = projectRef(env);
  if (!ref) return { action: "skipped", reason: "no_ref" };

  try {
    // 1. Is it really down? Any answer below 500 means Supabase is up: nothing to do.
    const health = await doFetch(`${env.SUPABASE_URL}/auth/v1/health`, {
      headers: { apikey: env.SUPABASE_ANON_KEY },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => null);
    if (health) await health.text();
    if (health && health.status < 500) {
      cachedStatus = null;
      return { action: "none", reason: "reachable" };
    }

    // 2. What does Supabase say about the project? (a recent answer is reused)
    const auth = { Authorization: `Bearer ${token}` };
    let status: string;
    if (!force && cachedStatus && now - cachedStatus.at < STATUS_CACHE_MS) {
      status = cachedStatus.status;
    } else {
      const info = await doFetch(`${MANAGEMENT_API}/projects/${ref}`, { headers: auth, signal: AbortSignal.timeout(TIMEOUT_MS) });
      const body = await info.text();
      if (!info.ok) return logged({ action: "error", message: `project status: HTTP ${info.status}` });
      status = String((JSON.parse(body) as { status?: unknown }).status ?? "UNKNOWN");
      cachedStatus = { at: now, status };
    }
    // Already coming back (RESTORING, COMING_UP...), healthy, or still PAUSING (a restore would be refused): wait.
    if (status !== "INACTIVE") return { action: "none", status };
    // Paused, but a restore was requested a moment ago (the status takes a while to change): wait for it.
    if (!force && now - lastRestore < RESTORE_THROTTLE_MS) return { action: "none", status };

    // 3. Paused: ask for the restore. It takes a few minutes; the site's health check notices when it is back.
    lastRestore = now;
    const restore = await doFetch(`${MANAGEMENT_API}/projects/${ref}/restore`, { method: "POST", headers: auth, signal: AbortSignal.timeout(TIMEOUT_MS) });
    await restore.text();
    if (!restore.ok) return logged({ action: "error", message: `restore: HTTP ${restore.status}` });
    return logged({ action: "restore_requested", status: "INACTIVE" });
  } catch (e) {
    return logged({ action: "error", message: e instanceof Error ? e.message : String(e) });
  }
}

function logged(result: WakeResult): WakeResult {
  const line = `Supabase wake: ${JSON.stringify(result)}`;
  if (result.action === "error") console.error(line);
  else console.log(line);
  return result;
}

/**
 * `POST /wake-supabase` on the Worker: called by the site's health check when it sees Supabase down. Public and
 * without a body: the worst anyone can do is ask for a status check, which is throttled. Answers with the outcome
 * (no details) so the site can say "religando".
 */
export async function handleWakeRequest(request: Request, env: WakeEnv, deps?: { doFetch?: typeof fetch; now?: number }): Promise<Response> {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-max-age": "86400" };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });
  const result = await wakeSupabase(env, deps);
  const reply: { action: WakeResult["action"]; status?: string } = { action: result.action };
  if ("status" in result) reply.status = result.status;
  return new Response(JSON.stringify(reply), { status: 200, headers: { ...cors, "content-type": "application/json" } });
}
