import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";
import { gateToken } from "@/lib/gate";

// The password gate that protects the whole site (all the games): without a valid cookie,
// everything goes to /gate, except the gate itself, the route that validates the password and the
// static files. The cookie is signed with the gate password, so a hand-made one doesn't work.

const SECRET = "senha-do-portao";
let valid = "";
beforeEach(async () => {
  vi.stubEnv("SITE_GATE_PASSWORD", SECRET);
  vi.stubEnv("SITE_GATE_SECRET", "");
  valid = `fodinha_gate=${await gateToken(SECRET)}`;
});
afterEach(() => vi.unstubAllEnvs());

const request = (path: string, cookie?: string) =>
  new NextRequest(`http://localhost:3000${path}`, { headers: cookie ? { cookie } : {} });
const isRedirectToGate = (res: Response) => res.status === 307 && new URL(res.headers.get("location")!).pathname === "/gate";

describe("portão do site", () => {
  it("sem o cookie, qualquer página de qualquer jogo vai pro portão, guardando pra onde voltar", async () => {
    for (const path of ["/", "/lobby", "/lobby/ludo", "/lobby/dobble", "/ludo/ABCD", "/dobble/ABCD", "/game/ABCD"]) {
      const res = await proxy(request(path));
      expect(isRedirectToGate(res), path).toBe(true);
      expect(new URL(res.headers.get("location")!).searchParams.get("next")).toBe(path);
    }
  });

  it("guarda também a query da sala (o ?bots=... das partidas contra bots não se perde)", async () => {
    const res = await proxy(request("/ludo/ABCDEF?bots=3&level=hard&color=red"));
    expect(new URL(res.headers.get("location")!).searchParams.get("next")).toBe("/ludo/ABCDEF?bots=3&level=hard&color=red");
  });

  it("com o cookie assinado certo, deixa passar", async () => {
    for (const path of ["/lobby", "/ludo/ABCD", "/dobble/ABCD?bots=2", "/game/ABCD"]) {
      const res = await proxy(request(path, valid));
      expect(res.status, path).toBe(200);
      expect(res.headers.get("location")).toBeNull();
    }
  });

  it("cookie feito à mão não vale (inclusive o antigo fodinha_gate=1)", async () => {
    for (const cookie of ["fodinha_gate=1", "fodinha_gate=0", "fodinha_gate=true", "fodinha_gate=", "outro=1", `${valid}x`]) {
      expect(isRedirectToGate(await proxy(request("/lobby", cookie))), cookie).toBe(true);
    }
  });

  it("trocar a senha invalida o cookie de todo mundo", async () => {
    vi.stubEnv("SITE_GATE_PASSWORD", "senha-nova");
    expect(isRedirectToGate(await proxy(request("/lobby", valid)))).toBe(true);
  });

  it("SITE_GATE_SECRET, se existir, é o que assina (a senha pode mudar sem deslogar ninguém)", async () => {
    vi.stubEnv("SITE_GATE_SECRET", "outro-segredo");
    expect(isRedirectToGate(await proxy(request("/lobby", valid)))).toBe(true);
    const signed = `fodinha_gate=${await gateToken("outro-segredo")}`;
    expect((await proxy(request("/lobby", signed))).status).toBe(200);
  });

  it("sem senha configurada, ninguém passa (nem com cookie)", async () => {
    vi.stubEnv("SITE_GATE_PASSWORD", "");
    expect(isRedirectToGate(await proxy(request("/lobby", valid)))).toBe(true);
  });

  it("o portão, a rota da senha, os temas e o favicon passam sem cookie (senão ninguém entra)", async () => {
    for (const path of ["/gate", "/gate?next=%2Flobby", "/api/gate", "/themes/bg_aquarium.jpg", "/favicon.ico"]) {
      const res = await proxy(request(path));
      expect(res.status, path).toBe(200);
    }
  });
});
