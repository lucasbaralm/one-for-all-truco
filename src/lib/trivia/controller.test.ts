import { describe, expect, it } from "vitest";
import { manualClock, mulberry32 } from "@/lib/testing/clock";
import { TIMING } from "./config";
import { TriviaController } from "./controller";
import { type TriviaState, createLobby } from "./engine";

function room({ bots = [] as ("easy" | "medium" | "hard")[], people = ["ana", "bia"], seed = 1, count = 5, seconds = 15, speed = 1 } = {}) {
  const clock = manualClock();
  const states: TriviaState[] = [];
  const c = new TriviaController(createLobby(), { rng: mulberry32(seed), now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, onChange: (s) => states.push(s), speed });
  for (const name of people) c.dispatch(name, { type: "join", name });
  c.dispatch(people[0], { type: "set_count", count });
  c.dispatch(people[0], { type: "set_seconds", seconds });
  for (const level of bots) c.dispatch(people[0], { type: "add_bot", level });
  const start = () => c.dispatch(people[0], { type: "start" });
  /** Starts and waits for the first question. */
  const question = () => {
    start();
    clock.advance(TIMING.FIRST_READY_MS / speed);
    expect(c.state.phase).toBe("question");
  };
  const right = () => c.state.quiz[c.state.no - 1].right;
  const say = (who: string, option: number, no = c.state.no) => c.dispatch(who, { type: "answer", no, option });
  return { c, clock, states, start, question, right, say };
}
const p = (c: TriviaController, id: string) => c.state.players.find((x) => x.id === id)!;

describe("ajustes", () => {
  it("só o host muda, e mensagem desconhecida não passa", () => {
    const { c } = room();
    expect(c.dispatch("bia", { type: "set_count", count: 20 })).toEqual({ ok: false, error: "not_host" });
    expect(c.dispatch("bia", { type: "set_themes", themes: ["brasil"] })).toEqual({ ok: false, error: "not_host" });
    expect(c.dispatch("ana", { type: "set_themes", themes: ["brasil", "musica"] }).ok).toBe(true);
    expect(c.dispatch("ana", { type: "xyz" } as never)).toEqual({ ok: false, error: "unknown_message" });
    expect(c.state).toMatchObject({ themes: ["brasil", "musica"], count: 5, seconds: 15 });
  });
});

describe("tempo da pergunta", () => {
  it("os pontos saem do relógio do servidor", () => {
    const { c, clock, question, right, say } = room();
    question();
    clock.advance(3_000);
    say("ana", right());
    clock.advance(4_500);
    say("bia", right());
    clock.advance(TIMING.CLOSE_MS);
    expect([c.state.phase, p(c, "ana").gain, p(c, "bia").gain]).toEqual(["reveal", 900, 750]);
  });

  it("fecha pouco depois que todos responderam, sem esperar o tempo acabar", () => {
    const { c, clock, question, say } = room();
    question();
    say("ana", 0);
    clock.advance(5_000);
    expect(c.state.phase).toBe("question");
    say("bia", 0);
    clock.advance(TIMING.CLOSE_MS - 1);
    expect(c.state.phase).toBe("question");
    clock.advance(1);
    expect(c.state.phase).toBe("reveal");
  });

  it("acaba no tempo, e quem não respondeu fica sem pontos", () => {
    const { c, clock, question, right, say } = room({ seconds: 10 });
    question();
    say("ana", right());
    clock.advance(9_999);
    expect(c.state.phase).toBe("question");
    clock.advance(1);
    expect([c.state.phase, p(c, "bia").choice, p(c, "bia").gain]).toEqual(["reveal", null, 0]);
    expect(say("bia", right())).toEqual({ ok: false, error: "too_late" });
  });

  it("quem cai não segura a pergunta; se volta antes de fechar, ainda responde", () => {
    const { c, clock, question, say } = room({ people: ["ana", "bia", "caio"] });
    question();
    say("ana", 0);
    say("bia", 1);
    c.setConnected("caio", false);
    clock.advance(TIMING.CLOSE_MS - 100);
    c.setConnected("caio", true);
    clock.advance(2_000);
    expect(c.state.phase).toBe("question");
    expect(say("caio", 2).ok).toBe(true);
    c.setConnected("caio", false);
    clock.advance(TIMING.CLOSE_MS);
    expect([c.state.phase, p(c, "caio").choice]).toEqual(["reveal", 2]);
  });

  it("um clique que chega na pergunta seguinte não conta pra ela", () => {
    const { c, clock, question, say } = room();
    question();
    clock.advance(15_000 + TIMING.REVEAL_MS + TIMING.RANKING_MS + TIMING.READY_MS);
    expect([c.state.phase, c.state.no]).toEqual(["question", 2]);
    expect(say("ana", 1, 1)).toEqual({ ok: false, error: "too_late" });
    expect(p(c, "ana").choice).toBeNull();
  });

  it("resposta repetida ou recusada não avisa ninguém", () => {
    const { states, question, say } = room();
    question();
    say("ana", 0);
    const before = states.length;
    say("ana", 1);
    say("bia", 9);
    expect(states.length).toBe(before);
  });
});

describe("ritmo", () => {
  it("todos tocam em continuar: a próxima vem na hora", () => {
    const { c, clock, question, say } = room();
    question();
    say("ana", 0);
    say("bia", 0);
    clock.advance(TIMING.CLOSE_MS);
    c.dispatch("ana", { type: "next", no: 1 });
    clock.advance(100);
    expect(c.state.phase).toBe("reveal");
    c.dispatch("bia", { type: "next", no: 1 });
    clock.advance(0);
    expect([c.state.phase, c.state.no]).toEqual(["ready", 2]);
  });

  it("sala vazia para o relógio; na volta a pergunta ganha o tempo inteiro de novo", () => {
    const { c, clock, question } = room({ seconds: 10 });
    question();
    clock.advance(6_000);
    c.setPaused(true);
    clock.advance(60_000);
    expect(c.state.phase).toBe("question");
    c.setPaused(false);
    expect(c.state.deadline).toBe(clock.now() + 10_000);
    clock.advance(9_999);
    expect(c.state.phase).toBe("question");
    clock.advance(1);
    expect(c.state.phase).toBe("reveal");
  });

  it("speed encurta as esperas, não os pontos", () => {
    const { c, clock, question, right, say } = room({ speed: 4 });
    question();
    clock.advance(750); // 3 s of the game's clock
    say("ana", right());
    clock.advance(3_000);
    expect([c.state.phase, p(c, "ana").gain]).toEqual(["reveal", 900]);
  });
});

describe("bots", () => {
  it("respondem no tempo que planejaram enquanto alguém ainda pensa", () => {
    const { c, clock, question } = room({ people: ["ana"], bots: ["easy", "medium", "hard"] });
    question();
    const plan = [...c.state.plan].sort((a, b) => a.ms - b.ms);
    clock.advance(plan[0].ms - 1);
    expect(c.state.players.filter((x) => x.choice !== null)).toEqual([]);
    clock.advance(1);
    expect(p(c, plan[0].id)).toMatchObject({ choice: plan[0].choice, ms: plan[0].ms });
    clock.advance(plan[2].ms - plan[0].ms);
    expect(c.state.players.filter((x) => x.bot && x.choice === null)).toEqual([]);
    expect(c.state.phase).toBe("question");
  });

  it("depois que todas as pessoas respondem ninguém espera bot, mas eles pontuam pelo tempo planejado", () => {
    const { c, clock, question, right, say } = room({ people: ["ana"], bots: ["easy", "easy", "easy"] });
    question();
    const plan = [...c.state.plan];
    clock.advance(100);
    say("ana", right());
    clock.advance(3 * TIMING.BOT_HURRY_MS + TIMING.CLOSE_MS);
    expect(c.state.phase).toBe("reveal");
    for (const b of plan) expect(p(c, b.id)).toMatchObject({ choice: b.choice, ms: b.ms });
  });

  it.each([1, 2, 3, 4, 5, 6])("partida inteira com bots chega ao fim com as contas certas (semente %i)", (seed) => {
    const { c, clock, states, start } = room({ people: ["ana"], bots: ["easy", "medium", "hard", "hard", "easy"], seed, count: 10, seconds: 10 });
    start();
    expect(clock.runAll(2_000)).toBe(true);
    expect(c.state.phase).toBe("game_over");
    const reveals = states.filter((s, i) => s.phase === "reveal" && states[i - 1].phase === "question");
    expect(reveals).toHaveLength(10);
    for (const x of c.state.players) expect(reveals.reduce((n, s) => n + s.players.find((y) => y.id === x.id)!.gain, 0)).toBe(x.score);
    expect(c.state.standings!.map((s) => s.score)).toEqual([...c.state.standings!.map((s) => s.score)].sort((a, b) => b - a));
    expect(p(c, "ana").score).toBe(0);
  });

  it("o difícil ganha do fácil quase sempre", () => {
    let hard = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { c, clock, start } = room({ people: ["ana"], bots: ["easy", "hard"], seed, count: 10 });
      start();
      clock.runAll(1_000);
      if (c.state.winnerId === "bot:2") hard++;
    }
    expect(hard).toBeGreaterThan(48);
  });
});

describe("revanche", () => {
  it("as perguntas são outras", () => {
    const { c, clock, start } = room({ count: 20 });
    start();
    const first = c.state.quiz.map((q) => q.id);
    clock.runAll(1_000);
    c.dispatch("bia", { type: "rematch" });
    expect([c.state.phase, c.state.count]).toEqual(["lobby", 20]);
    start();
    expect(c.state.quiz.filter((q) => first.includes(q.id))).toEqual([]);
  });
});
