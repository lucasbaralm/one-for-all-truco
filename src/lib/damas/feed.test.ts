import { describe, expect, it } from "vitest";
import { DamasState, claimWin, createLobby, joinLobby, playMove, resign, setPlayerConnected, startGame, toView } from "./engine";
import { REASON_LABEL, diffDamas } from "./feed";
import { botsSetupMessages, parseBotsSetup } from "./setup";

const at = (name: string) => (8 - Number(name[1])) * 8 + "abcdefgh".indexOf(name[0]);
const good = (r: { ok: true; state: DamasState } | { ok: false; error: string }) => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const start = () => good(startGame(good(joinLobby(good(joinLobby(createLobby(), { id: "Ana", name: "Ana" })), { id: "Bia", name: "Bia" })), () => 0));
const texts = (a: DamasState | null, b: DamasState, me: string) => diffDamas(a && toView(a, me), toView(b, me), { me }).items.map((i) => i.text);

describe("histórico das Damas", () => {
  it("começo, lance e captura, com o nome das casas", () => {
    const s0 = start();
    expect(diffDamas(null, toView(s0, "Ana"), { me: "Ana" })).toMatchObject({ reset: true, items: [{ text: "▶️ Você joga com as claras e começa" }] });
    const s1 = good(playMove(s0, "Ana", at("c3"), [at("d4")]));
    expect(texts(s0, s1, "Bia")).toEqual(["Ana: c3 → d4"]);
    const s2 = good(playMove(s1, "Bia", at("f6"), [at("e5")]));
    const s3 = good(playMove(s2, "Ana", at("d4"), [at("f6")]));
    expect(diffDamas(toView(s2, "Bia"), toView(s3, "Bia"), { me: "Bia" }).items).toMatchObject([{ text: "Ana: d4 → f6, capturou 1", tone: "bad" }]);
    // A reload in the middle doesn't invent history, and the same view twice says nothing.
    expect(texts(null, s3, "Ana")).toEqual([]);
    expect(texts(s3, s3, "Ana")).toEqual([]);
  });

  it("dama, fim, empate e quem caiu", () => {
    const s0 = start();
    expect(texts(s0, good(resign(s0, "Bia")), "Ana")).toEqual(["🏆 Você venceu (por desistência)"]);
    const gone = setPlayerConnected(s0, "Bia", false, 0);
    expect(texts(s0, gone, "Ana")).toEqual(["📡 Bia desconectou"]);
    expect(texts(gone, good(claimWin(gone, "Ana", 60_000)), "Bia")).toEqual(["🏆 Ana venceu (por abandono)"]);
    const draw = { ...toView(s0, "Ana"), phase: "game_over" as const, eventSeq: 99, events: [{ t: "end" as const, reason: "repeat" as const, winner: null }] };
    expect(diffDamas(toView(s0, "Ana"), draw, { me: "Ana" }).items[0].text).toBe("🤝 Empate: a mesma posição se repetiu 3 vezes");
    const crowned = { ...toView(s0, "Ana"), eventSeq: 99, events: [{ t: "move" as const, p: "Ana", side: "white" as const, from: at("c7"), to: at("b8"), captured: 0, crowned: true }] };
    expect(diffDamas(toView(s0, "Ana"), crowned, { me: "Ana" }).items.map((i) => i.text)).toEqual(["Você: c7 → b8", "👑 Você fez uma dama"]);
  });

  it("nenhum texto usa travessão", () => {
    for (const t of Object.values(REASON_LABEL)) expect(t).not.toMatch(/[–—]/);
  });
});

describe("contra o bot pelo link", () => {
  it("lê o nível e manda o bot e o começo", () => {
    expect(parseBotsSetup({})).toBeUndefined();
    expect(parseBotsSetup({ bots: "1", level: "hard" })).toEqual({ level: "hard" });
    expect(parseBotsSetup({ bots: "9", level: "mestre" })).toEqual({ level: "medium" });
    expect(botsSetupMessages({ level: "easy" })).toEqual([{ type: "add_bot", level: "easy" }, { type: "start" }]);
  });
});
