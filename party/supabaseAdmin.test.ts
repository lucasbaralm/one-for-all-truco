import { afterEach, describe, expect, it, vi } from "vitest";
import { serverWriteHeaders } from "./supabaseAdmin";

afterEach(() => vi.restoreAllMocks());

describe("chave do servidor pra gravar o histórico", () => {
  it("chave secreta nova (sb_secret_...): só no apikey (não é um JWT)", () => {
    expect(serverWriteHeaders({ SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "sb_secret_xyz" })).toEqual({ apikey: "sb_secret_xyz" });
  });

  it("service_role antiga (JWT): no apikey e no Authorization", () => {
    expect(serverWriteHeaders({ SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "eyJhbGciOi.x.y" })).toEqual({
      apikey: "eyJhbGciOi.x.y",
      Authorization: "Bearer eyJhbGciOi.x.y",
    });
  });

  it("sem a chave secreta: cai pra chave pública e avisa (uma vez só)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(serverWriteHeaders({ SUPABASE_ANON_KEY: "anon" })).toEqual({ apikey: "anon", Authorization: "Bearer anon" });
    serverWriteHeaders({ SUPABASE_ANON_KEY: "anon" });
    expect(warn.mock.calls.length).toBeLessThanOrEqual(1);
  });
});
