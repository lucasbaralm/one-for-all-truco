import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkParty, checkSupabase, elapsedLabel, partyBaseUrl, partyHost, requestSupabaseWake, wakePhase } from "./services";

// The "is the service up?" tests that feed the menu warning and the
// rooms' panel. The fetch is fake: answering, failing or never answering.

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_PARTY_HOST", "localhost:1999");
  vi.stubEnv("NEXT_PUBLIC_PARTYKIT_HOST", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proj.supabase.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("partyHost", () => {
  it("NEXT_PUBLIC_PARTY_HOST manda; o nome antigo (PartyKit) vale enquanto o novo não existe", () => {
    expect(partyHost()).toBe("localhost:1999");
    vi.stubEnv("NEXT_PUBLIC_PARTY_HOST", "");
    vi.stubEnv("NEXT_PUBLIC_PARTYKIT_HOST", "fodinha.user.partykit.dev");
    expect(partyHost()).toBe("fodinha.user.partykit.dev");
    vi.stubEnv("NEXT_PUBLIC_PARTY_HOST", "fodinha-party.user.workers.dev");
    expect(partyHost()).toBe("fodinha-party.user.workers.dev");
    vi.stubEnv("NEXT_PUBLIC_PARTY_HOST", "");
    vi.stubEnv("NEXT_PUBLIC_PARTYKIT_HOST", "");
    expect(partyHost()).toBeUndefined();
  });
});

describe("partyBaseUrl", () => {
  it("usa http em endereços locais e da rede interna, https no resto", () => {
    for (const host of ["localhost:1999", "127.0.0.1:1999", "[::1]:1999", "192.168.15.2:1999", "10.0.0.5:1999", "172.16.0.9:1999", "172.31.255.1:1999"]) {
      expect(partyBaseUrl(host), host).toBe(`http://${host}`);
    }
    for (const host of ["fodinha-party.user.workers.dev", "172.32.0.1:1999", "172.15.0.1", "example.com:443"]) {
      expect(partyBaseUrl(host), host).toBe(`https://${host}`);
    }
  });

  it("sem host configurado não há URL", () => {
    expect(partyBaseUrl("")).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_PARTY_HOST", "");
    expect(partyBaseUrl()).toBeNull();
  });
});

describe("checkParty", () => {
  it("qualquer resposta HTTP — até um 404 — significa que o servidor está de pé (e pede em no-cors)", async () => {
    const fetchMock = vi.fn(async () => new Response("not found", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await checkParty()).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:1999/");
    expect(init.mode).toBe("no-cors");
  });

  it("erro de rede (nada escutando na porta) = fora do ar", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    expect(await checkParty()).toBe(false);
  });

  it("sem NEXT_PUBLIC_PARTY_HOST nem tenta a rede — está 'fora do ar' pra quem joga", async () => {
    vi.stubEnv("NEXT_PUBLIC_PARTY_HOST", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await checkParty()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("servidor que não responde é dado como fora do ar depois de 4s", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))))
      )
    );
    const result = checkParty();
    await vi.advanceTimersByTimeAsync(3900);
    let settled = false;
    void result.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false); // still waiting
    await vi.advanceTimersByTimeAsync(200);
    expect(await result).toBe(false);
  });
});

describe("checkSupabase", () => {
  it("responde ao health check do Auth, mandando a apikey", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await checkSupabase()).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://proj.supabase.test/auth/v1/health");
    expect((init.headers as Record<string, string>).apikey).toBe("anon-key");
  });

  it("qualquer coisa abaixo de 500 conta como no ar (até 401: o serviço respondeu)", async () => {
    for (const status of [200, 204, 401, 404]) {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(status === 204 ? null : "", { status }))); // 204 can't have a body
      expect(await checkSupabase(), `status ${status}`).toBe(true);
    }
  });

  it("5xx (projeto pausado, instabilidade) e erro de rede = fora do ar", async () => {
    for (const status of [500, 502, 503, 540]) {
      vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status })));
      expect(await checkSupabase(), `status ${status}`).toBe(false);
    }
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    expect(await checkSupabase()).toBe(false);
  });

  it("sem NEXT_PUBLIC_SUPABASE_URL não tenta a rede", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await checkSupabase()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("religar o Supabase pausado (o que a tela mostra)", () => {
  it("restore pedido ou projeto voltando = religando; pausando = esperando pausar; o resto = nada a fazer daqui", () => {
    expect(wakePhase({ action: "restore_requested", status: "INACTIVE" })).toBe("waking");
    for (const status of ["INACTIVE", "RESTORING", "COMING_UP", "ACTIVE_HEALTHY"]) expect(wakePhase({ action: "none", status })).toBe("waking");
    expect(wakePhase({ action: "none", status: "PAUSING" })).toBe("pausing");
    expect(wakePhase({ action: "none", status: "RESTORE_FAILED" })).toBe("unavailable");
    expect(wakePhase({ action: "skipped" })).toBe("unavailable");
    expect(wakePhase({ action: "error" })).toBe("unavailable");
    expect(wakePhase({ action: "none" })).toBe("unavailable"); // the Worker reaches Supabase fine
    expect(wakePhase(null)).toBe("unavailable");
  });

  it("pede ao Worker com POST /wake-supabase e devolve a resposta", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ action: "restore_requested", status: "INACTIVE" }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    expect(await requestSupabaseWake()).toEqual({ action: "restore_requested", status: "INACTIVE" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:1999/wake-supabase");
    expect(init.method).toBe("POST");
  });

  it("Worker fora do ar ou respondendo erro: null", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    expect(await requestSupabaseWake()).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    expect(await requestSupabaseWake()).toBeNull();
  });

  it("tempo de espera legível", () => {
    expect(elapsedLabel(0)).toBe("0 s");
    expect(elapsedLabel(45_400)).toBe("45 s");
    expect(elapsedLabel(65_000)).toBe("1 min 05 s");
    expect(elapsedLabel(-5)).toBe("0 s");
  });
});
