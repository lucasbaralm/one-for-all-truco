import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomEntry } from "../src/lib/rooms";
import { DIRECTORY_TTL_MS, RoomDirectory, handleRoomsRequest } from "./directory";
import { HEARTBEAT_MS } from "./room-link";
import { stubSupabase } from "./test-utils";

const entry = (room: string, over: Partial<RoomEntry> = {}): RoomEntry => ({ game: "uno", room, phase: "open", host: "Ana", players: [], watchers: 0, since: 0, ...over });
const env = { SUPABASE_URL: "http://supabase.test", SUPABASE_ANON_KEY: "anon" };
const checks = () => (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.length;

beforeEach(() => {
  vi.useFakeTimers();
  stubSupabase([]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("lista de salas (diretório)", () => {
  it("guarda a última versão de cada sala e esquece quem saiu", () => {
    const d = new RoomDirectory(env);
    d.report(entry("AAAA"));
    d.report(entry("AAAA", { phase: "playing" }));
    d.report(entry("AAAA", { game: "ludo" }));
    expect(d.list().map((r) => `${r.game}:${r.phase}`)).toEqual(["uno:playing", "ludo:open"]);
    d.remove("uno:AAAA");
    d.remove("uno:NADA");
    expect(d.list().map((r) => r.game)).toEqual(["ludo"]);
  });

  it("uma sala que ficou muda some; a que continua dando sinal fica", () => {
    const d = new RoomDirectory(env);
    d.report(entry("MUDA"));
    d.report(entry("VIVA"));
    for (let t = 0; t <= DIRECTORY_TTL_MS; t += HEARTBEAT_MS) {
      vi.advanceTimersByTime(HEARTBEAT_MS);
      d.report(entry("VIVA"));
    }
    expect(d.list().map((r) => r.room)).toEqual(["VIVA"]);
    expect(DIRECTORY_TTL_MS).toBeGreaterThan(2 * HEARTBEAT_MS); // one lost message must not take a live room off the list
  });
});

describe("GET /rooms", () => {
  const ask = (d: RoomDirectory, init: RequestInit = {}) => handleRoomsRequest(new Request("http://x/rooms", init), (t) => d.listFor(t));
  const as = (token: string): RequestInit => ({ headers: { authorization: `Bearer ${token}` } });

  it("só responde a quem está logado", async () => {
    const d = new RoomDirectory(env);
    d.report(entry("AAAA"));
    for (const init of [{}, as("inventado"), { headers: { authorization: "user:Ana" } }]) {
      const res = await ask(d, init);
      expect(res.status).toBe(401);
      expect(await res.text()).not.toContain("AAAA");
    }
    const res = await ask(d, as("user:Ana"));
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(((await res.json()) as { rooms: RoomEntry[] }).rooms.map((r) => r.room)).toEqual(["AAAA"]);
  });

  it("confere o login uma vez a cada 5 minutos, não a cada consulta", async () => {
    const d = new RoomDirectory(env);
    for (let i = 0; i < 5; i++) await ask(d, as("user:Ana"));
    expect(checks()).toBe(1);
    vi.advanceTimersByTime(5 * 60_000 + 1);
    await ask(d, as("user:Ana"));
    expect(checks()).toBe(2);
  });

  it("um login recusado é conferido de novo na próxima vez", async () => {
    const d = new RoomDirectory(env);
    await ask(d, as("ruim"));
    await ask(d, as("ruim"));
    expect(checks()).toBe(2);
  });

  it("Supabase fora do ar: 503 (diferente de login recusado)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect((await ask(new RoomDirectory(env), as("user:Ana"))).status).toBe(503);
  });

  it("preflight do navegador e outros métodos", async () => {
    const d = new RoomDirectory(env);
    const pre = await ask(d, { method: "OPTIONS" });
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-headers")).toContain("authorization");
    expect((await ask(d, { method: "POST" })).status).toBe(405);
  });
});
