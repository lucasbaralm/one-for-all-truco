import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";
import { proxy } from "@/proxy";

beforeEach(() => {
  vi.stubEnv("SITE_GATE_PASSWORD", "abre-te-sesamo");
  vi.stubEnv("SITE_GATE_SECRET", "");
});
afterEach(() => vi.unstubAllEnvs());

const login = (body: unknown) =>
  POST(new NextRequest("http://localhost:3000/api/gate", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

describe("rota da senha do portão", () => {
  it("senha certa: devolve um cookie assinado que abre o portão", async () => {
    const res = await login({ password: "abre-te-sesamo" });
    expect(res.status).toBe(200);
    const cookie = res.cookies.get("fodinha_gate");
    expect(cookie?.value).toMatch(/^[0-9a-f]{64}$/);
    expect(cookie?.httpOnly).toBe(true);
    const page = await proxy(new NextRequest("http://localhost:3000/lobby", { headers: { cookie: `fodinha_gate=${cookie!.value}` } }));
    expect(page.status).toBe(200);
  });

  it("senha errada, sem senha ou corpo inválido: não dá cookie", async () => {
    for (const body of [{ password: "errada" }, {}, { password: 123 }]) {
      const res = await login(body);
      expect(res.status, JSON.stringify(body)).toBe(401);
      expect(res.cookies.get("fodinha_gate")).toBeUndefined();
    }
    expect((await login("{não é json")).status).toBe(400);
  });
});
