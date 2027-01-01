import { describe, expect, it } from "vitest";
import { manualClock, mulberry32 } from "@/lib/testing/clock";
import { BotaoController } from "./controller";
import { TIMING, createLobby } from "./engine";
import { botaoLines, myChips, resultLabel, standingLine } from "./feed";
import { parseSetup, setupMessages } from "./setup";

function room(bot = false, speed = 1) {
  const clock = manualClock();
  let commits = 0;
  const c = new BotaoController(createLobby(), { rng: mulberry32(3), now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, onChange: () => commits++, speed });
  c.dispatch("ana", { type: "join", name: "ana" });
  if (bot) c.dispatch("ana", { type: "add_bot", level: "easy" });
  else c.dispatch("bia", { type: "join", name: "bia" });
  return { c, clock, commits: () => commits };
}
const turnOf = (c: BotaoController) => c.state.players.find((p) => p.side === c.state.turn)!.id;

describe("controle da sala", () => {
  it("só o host mexe nos gols e começa; a mesa é de 2", () => {
    const { c } = room();
    expect(c.dispatch("bia", { type: "set_target", goals: 1 })).toEqual({ ok: false, error: "not_host" });
    expect(c.dispatch("bia", { type: "start" })).toEqual({ ok: false, error: "not_host" });
    expect(c.dispatch("caio", { type: "join", name: "caio" })).toEqual({ ok: false, error: "room_full" });
    expect(c.dispatch("ana", { type: "add_bot", level: "easy" })).toEqual({ ok: false, error: "room_full" });
    expect(c.dispatch("ana", { type: "set_target", goals: 1 }).ok).toBe(true);
    expect(c.dispatch("ana", { type: "start" }).ok).toBe(true);
    expect(c.dispatch("ana", { type: "nada" } as never)).toEqual({ ok: false, error: "unknown_message" });
  });

  it("quem não joga em 30 s perde a vez", () => {
    const { c, clock } = room();
    c.dispatch("ana", { type: "start" });
    const first = turnOf(c);
    clock.advance(TIMING.AIM_MS - 1);
    expect(turnOf(c)).toBe(first);
    clock.advance(2);
    expect(turnOf(c)).not.toBe(first);
    expect(c.state.events).toEqual([{ t: "pass", p: first }]);
  });

  it("quem caiu perde a vez mais cedo; quem volta a tempo joga com o tempo que tinha", () => {
    const { c, clock } = room();
    c.dispatch("ana", { type: "start" });
    const first = turnOf(c);
    c.setConnected(first, false);
    clock.advance(TIMING.DISCONNECTED_MS - 100);
    c.setConnected(first, true);
    clock.advance(TIMING.DISCONNECTED_MS);
    expect(turnOf(c)).toBe(first);
    c.setConnected(first, false);
    clock.advance(TIMING.DISCONNECTED_MS + 1);
    expect(turnOf(c)).not.toBe(first);
  });

  it("os dois sumiram: a partida ainda acaba sozinha, empatada", () => {
    const { c, clock } = room();
    c.dispatch("ana", { type: "start" });
    c.setConnected("ana", false);
    c.setConnected("bia", false);
    expect(clock.runAll(500)).toBe(true);
    expect([c.state.phase, c.state.winnerId]).toEqual(["game_over", null]);
  });

  it("o bot espera a mesa parar e joga dentro do tempo", () => {
    const { c, clock } = room(true);
    c.dispatch("ana", { type: "start" });
    if (turnOf(c) === "ana") clock.advance(TIMING.AIM_MS + 1);
    expect(turnOf(c)).toBe("bot:1");
    const from = clock.now();
    clock.advance(TIMING.BOT_MAX_MS + 1);
    expect(c.state.replay?.no).toBe(1);
    expect(c.state.busyUntil).toBeGreaterThan(from + TIMING.BOT_MIN_MS);
  });

  it("sala vazia para tudo; na volta, o tempo recomeça", () => {
    const { c, clock } = room();
    c.dispatch("ana", { type: "start" });
    const first = turnOf(c);
    c.setPaused(true);
    clock.advance(10 * 60_000);
    expect(turnOf(c)).toBe(first);
    c.setPaused(false);
    expect(c.state.deadline).toBe(c.clock() + TIMING.AIM_MS);
  });

  it("um peteleco recusado não muda nada, e revanche só depois do fim", () => {
    const { c, commits } = room();
    c.dispatch("ana", { type: "start" });
    const before = commits();
    expect(c.dispatch(turnOf(c), { type: "flick", button: 0, vx: 1, vy: 1 })).toEqual({ ok: false, error: "bad_flick" });
    expect(c.dispatch("ana", { type: "rematch" }).ok).toBe(false);
    expect(commits()).toBe(before);
  });
});

describe("textos e link contra o bot", () => {
  it("as linhas do histórico falam com quem está olhando", () => {
    const { c } = room();
    c.dispatch("ana", { type: "start" });
    const players = c.state.players.map((p) => ({ ...p, goals: p.id === "ana" ? 2 : 1 }));
    const say = (event: object, me: string | null) => botaoLines({ ...c.state, players, events: [event as never] }, me)[0];
    expect(say({ t: "goal", p: "ana", own: false }, "ana")).toMatchObject({ text: "⚽ Gol! Você marcou (2 a 1)", tone: "good" });
    expect(say({ t: "goal", p: "ana", own: false }, "bia")).toMatchObject({ text: "⚽ Gol! ana marcou (2 a 1)", tone: "bad" });
    expect(say({ t: "goal", p: "ana", own: true }, "ana").text).toBe("⚽ Gol contra! Ponto pra você (2 a 1)");
    expect(say({ t: "goal", p: "ana", own: true }, null)).toMatchObject({ text: "⚽ Gol contra! Ponto pra ana (2 a 1)", tone: "special" });
    expect(say({ t: "end", p: null }, "ana").text).toBe("🤝 Fim de jogo: empate");
    expect(say({ t: "end", p: "bia" }, "ana").text).toBe("🏆 bia venceu!");
    for (const e of [{ t: "start", p: "ana" }, { t: "foul", p: "bia" }, { t: "miss", p: "bia" }, { t: "pass", p: "ana" }, { t: "golden" }]) expect(say(e, "ana").text).not.toMatch(/[–—]/);
  });
  it("resumo do fim", () => {
    const s = { playerId: "ana", name: "ana", goals: 1, shots: 9, fouls: 2 };
    expect([resultLabel(s), standingLine(s), myChips(s)]).toEqual(["1 gol", "9 toques · 2 faltas", ["⚽ 1 gol", "👆 9 toques", "🟨 2 faltas"]]);
    expect(standingLine({ ...s, shots: 1, fouls: 0 })).toBe("1 toque");
    expect(myChips(undefined)).toEqual([]);
  });
  it("?bots=1&level=&goals=", () => {
    expect(parseSetup({})).toBeUndefined();
    expect(parseSetup({ bots: "7", level: "hard", goals: "5" })).toEqual({ bots: 1, level: "hard", goals: 5 });
    expect(parseSetup({ bots: "1", level: "x", goals: "99" })).toEqual({ bots: 1, level: "medium", goals: 3 });
    expect(setupMessages({ bots: 1, level: "easy", goals: 2 })).toEqual([{ type: "set_target", goals: 2 }, { type: "add_bot", level: "easy" }, { type: "start" }]);
  });
});
