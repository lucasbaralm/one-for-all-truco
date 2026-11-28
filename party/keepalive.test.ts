import { afterEach, describe, expect, it, vi } from "vitest";
import { keepSupabaseAwake } from "./keepalive";

const env = { SUPABASE_URL: "https://abc.supabase.co", SUPABASE_ANON_KEY: "anon-key" };
type FetchMock = typeof fetch & ReturnType<typeof vi.fn>;
/** A fetch that answers each call with the next (status, body) in the list. */
const replies = (...list: [number, string][]) => {
  let i = 0;
  return vi.fn(async () => {
    const [status, body] = list[Math.min(i++, list.length - 1)];
    return new Response(body, { status });
  }) as unknown as FetchMock;
};
const call = (f: FetchMock, n: number) => f.mock.calls[n] as [string, RequestInit];

afterEach(() => vi.restoreAllMocks());

describe("keep-alive do Supabase", () => {
  it("escreve o batimento chamando a função keepalive() com a chave anônima", async () => {
    const doFetch = replies([200, '"2026-11-28T12:00:00+00:00"']);
    await keepSupabaseAwake(env, doFetch);
    expect(doFetch).toHaveBeenCalledTimes(1);
    const [url, init] = call(doFetch, 0);
    expect(url).toBe("https://abc.supabase.co/rest/v1/rpc/keepalive");
    expect(init.method).toBe("POST");
    expect(init.body).toBe("{}");
    expect(init.headers).toEqual({ apikey: "anon-key", Authorization: "Bearer anon-key", "Content-Type": "application/json" });
  });

  it("sem a função instalada (404), cai pra leitura de uma linha de rooms e dá certo", async () => {
    const doFetch = replies([404, '{"code":"PGRST202"}'], [200, "[]"]);
    await expect(keepSupabaseAwake(env, doFetch)).resolves.toBeUndefined();
    expect(doFetch).toHaveBeenCalledTimes(2);
    const [url, init] = call(doFetch, 1);
    expect(url).toBe("https://abc.supabase.co/rest/v1/rooms?select=id&limit=1");
    expect(init.method ?? "GET").toBe("GET");
    expect(init.body).toBeUndefined();
  });

  it("a leitura de reserva também falha alto se o Supabase responder erro", async () => {
    await expect(keepSupabaseAwake(env, replies([404, "{}"], [401, "{}"]))).rejects.toThrow("HTTP 401");
  });

  it("projeto pausado ou chave errada na escrita lança com o status (sem tentar a leitura)", async () => {
    const paused = replies([540, "paused"]);
    await expect(keepSupabaseAwake(env, paused)).rejects.toThrow("HTTP 540");
    expect(paused).toHaveBeenCalledTimes(1);
    await expect(keepSupabaseAwake(env, replies([401, "{}"]))).rejects.toThrow("HTTP 401");
  });

  it("falha de rede lança (o Cloudflare mostra a execução como falha)", async () => {
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(keepSupabaseAwake(env, down)).rejects.toThrow("fetch failed");
  });

  it("as requisições têm prazo (não ficam penduradas)", async () => {
    const doFetch = replies([404, "{}"], [200, "[]"]);
    await keepSupabaseAwake(env, doFetch);
    expect(call(doFetch, 0)[1].signal).toBeInstanceOf(AbortSignal);
    expect(call(doFetch, 1)[1].signal).toBeInstanceOf(AbortSignal);
  });
});
