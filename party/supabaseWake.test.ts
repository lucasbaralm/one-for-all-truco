import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RESTORE_THROTTLE_MS, STATUS_CACHE_MS, handleWakeRequest, projectRef, resetWakeThrottle, wakeSupabase } from "./supabaseWake";

const env = { SUPABASE_URL: "https://abcd1234.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_ACCESS_TOKEN: "sbp_token" };
type Route = (url: string, init?: RequestInit) => Response | Promise<Response>;
/** A fetch that answers by URL; records every call. */
const fakeFetch = (route: Route) => vi.fn(async (url: string, init?: RequestInit) => route(url, init)) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
const urls = (f: ReturnType<typeof vi.fn>) => f.mock.calls.map((c) => `${(c[1] as RequestInit | undefined)?.method ?? "GET"} ${c[0]}`);
const down = () => Promise.reject(new TypeError("fetch failed"));
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  resetWakeThrottle();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("religar o Supabase pausado", () => {
  it("o ref do projeto sai da URL (ou da variável, com domínio próprio)", () => {
    expect(projectRef({ SUPABASE_URL: "https://abcd1234.supabase.co" })).toBe("abcd1234");
    expect(projectRef({ SUPABASE_URL: "https://api.meusite.com" })).toBeNull();
    expect(projectRef({ SUPABASE_URL: "https://api.meusite.com", SUPABASE_PROJECT_REF: "xyz" })).toBe("xyz");
    expect(projectRef({ SUPABASE_URL: "não é url" })).toBeNull();
  });

  it("sem o token não faz nada (nem uma requisição)", async () => {
    const f = fakeFetch(down);
    expect(await wakeSupabase({ ...env, SUPABASE_ACCESS_TOKEN: undefined }, { doFetch: f })).toEqual({ action: "skipped", reason: "no_token" });
    expect(f).not.toHaveBeenCalled();
  });

  it("Supabase respondendo: não chama a API de gerenciamento", async () => {
    const f = fakeFetch(() => json({ ok: true }));
    expect(await wakeSupabase(env, { doFetch: f })).toEqual({ action: "none", reason: "reachable" });
    expect(urls(f)).toEqual(["GET https://abcd1234.supabase.co/auth/v1/health"]);
  });

  it("fora do ar e pausado (INACTIVE): pede o restore com o token", async () => {
    const f = fakeFetch((url) => {
      if (url.endsWith("/auth/v1/health")) return down();
      if (url.endsWith("/projects/abcd1234")) return json({ status: "INACTIVE" });
      return json({});
    });
    expect(await wakeSupabase(env, { doFetch: f })).toEqual({ action: "restore_requested", status: "INACTIVE" });
    expect(urls(f)).toEqual([
      "GET https://abcd1234.supabase.co/auth/v1/health",
      "GET https://api.supabase.com/v1/projects/abcd1234",
      "POST https://api.supabase.com/v1/projects/abcd1234/restore",
    ]);
    const restoreInit = f.mock.calls[2][1] as RequestInit;
    expect(restoreInit.headers).toEqual({ Authorization: "Bearer sbp_token" });
  });

  it("erro 5xx no health também conta como fora do ar", async () => {
    const f = fakeFetch((url) => (url.endsWith("/auth/v1/health") ? new Response("", { status: 540 }) : json({ status: "INACTIVE" })));
    expect((await wakeSupabase(env, { doFetch: f })).action).toBe("restore_requested");
  });

  it("já religando, pausando ou saudável: não pede restore de novo", async () => {
    for (const status of ["RESTORING", "COMING_UP", "PAUSING", "ACTIVE_HEALTHY"]) {
      resetWakeThrottle();
      const f = fakeFetch((url) => (url.endsWith("/auth/v1/health") ? down() : json({ status })));
      expect(await wakeSupabase(env, { doFetch: f })).toEqual({ action: "none", status });
      expect(urls(f).some((u) => u.endsWith("/restore"))).toBe(false);
    }
  });

  it("a API recusando (token sem permissão, plano) vira erro com o status, sem lançar", async () => {
    const forbidden = fakeFetch((url) => (url.endsWith("/auth/v1/health") ? down() : json({ message: "missing_permissions" }, 403)));
    expect(await wakeSupabase(env, { doFetch: forbidden })).toEqual({ action: "error", message: "project status: HTTP 403" });
    resetWakeThrottle();
    const noRestore = fakeFetch((url) => {
      if (url.endsWith("/auth/v1/health")) return down();
      if (url.endsWith("/restore")) return json({}, 402);
      return json({ status: "INACTIVE" });
    });
    expect(await wakeSupabase(env, { doFetch: noRestore })).toEqual({ action: "error", message: "restore: HTTP 402" });
  });

  it("pede o restore uma vez a cada 5 minutos; nesse meio tempo só informa o status", async () => {
    const f = fakeFetch((url) => (url.endsWith("/auth/v1/health") ? down() : json({ status: "INACTIVE" })));
    const t0 = 1_000_000;
    expect((await wakeSupabase(env, { doFetch: f, now: t0 })).action).toBe("restore_requested");
    expect(await wakeSupabase(env, { doFetch: f, now: t0 + RESTORE_THROTTLE_MS - 1 })).toEqual({ action: "none", status: "INACTIVE" });
    expect((await wakeSupabase(env, { doFetch: f, now: t0 + RESTORE_THROTTLE_MS })).action).toBe("restore_requested");
    expect(urls(f).filter((u) => u.endsWith("/restore"))).toHaveLength(2);
  });

  it("o status lido fica em cache por 15 s (o site pergunta a cada poucos segundos)", async () => {
    const f = fakeFetch((url) => (url.endsWith("/auth/v1/health") ? down() : json({ status: "RESTORING" })));
    const t0 = 2_000_000;
    await wakeSupabase(env, { doFetch: f, now: t0 });
    await wakeSupabase(env, { doFetch: f, now: t0 + STATUS_CACHE_MS - 1 });
    expect(urls(f).filter((u) => u.includes("api.supabase.com"))).toHaveLength(1);
    await wakeSupabase(env, { doFetch: f, now: t0 + STATUS_CACHE_MS });
    expect(urls(f).filter((u) => u.includes("api.supabase.com"))).toHaveLength(2);
  });

  it("force (o cron) ignora o cache e a espera entre restores", async () => {
    const f = fakeFetch((url) => (url.endsWith("/auth/v1/health") ? down() : json({ status: "INACTIVE" })));
    await wakeSupabase(env, { doFetch: f, now: 3_000_000 });
    expect((await wakeSupabase(env, { doFetch: f, now: 3_000_001, force: true })).action).toBe("restore_requested");
  });
});

describe("rota POST /wake-supabase", () => {
  const req = (method: string) => new Request("https://party.example/wake-supabase", { method });

  it("responde com o resultado (sem detalhes) e libera CORS pro site", async () => {
    const f = fakeFetch((url) => (url.endsWith("/auth/v1/health") ? down() : json({ status: "INACTIVE" })));
    const res = await handleWakeRequest(req("POST"), env, { doFetch: f });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(await res.json()).toEqual({ action: "restore_requested", status: "INACTIVE" });
  });

  it("erro não vaza a mensagem", async () => {
    const f = fakeFetch((url) => (url.endsWith("/auth/v1/health") ? down() : json({}, 401)));
    expect(await (await handleWakeRequest(req("POST"), env, { doFetch: f })).json()).toEqual({ action: "error" });
  });

  it("preflight e outros métodos", async () => {
    expect((await handleWakeRequest(req("OPTIONS"), env)).status).toBe(204);
    expect((await handleWakeRequest(req("GET"), env)).status).toBe(405);
  });
});
