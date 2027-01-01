import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BANK } from "../src/lib/trivia/bank";
import { THEMES, TIMING } from "../src/lib/trivia/config";
import type { TriviaState, TriviaView } from "../src/lib/trivia/engine";
import { type FakeConn, makeHarness, stubSupabase } from "./test-utils";
import TriviaRoom from "./trivia";

const history: { room_id: string; winner_name: string; players_summary: { name: string; score: number }[] }[] = [];
beforeEach(() => {
  history.length = 0;
  stubSupabase(history);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const view = (c: FakeConn) => c.last<{ state: TriviaView }>("state")!.state;
const saved = (h: { store: Map<string, unknown> }) => h.store.get("state") as TriviaState;
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** Ana (host) and Bia play, Zeca watches; the first question is open. */
async function match() {
  const h = makeHarness(TriviaRoom, { game: "trivia" });
  const [ana, bia, zeca] = [await h.connect("ana"), await h.connect("bia"), await h.connect("zeca")];
  await h.say(ana, { type: "join" });
  await h.say(bia, { type: "join" });
  await h.say(ana, { type: "set_count", count: 5 });
  await h.say(ana, { type: "start" });
  await wait(TIMING.FIRST_READY_MS);
  const quiz = saved(h).quiz;
  /** Plays the rest: what each one does in each question. */
  const answer = async (c: FakeConn, right: boolean) => {
    const { no } = view(c);
    await h.say(c, { type: "answer", no, option: right ? quiz[no - 1].right : (quiz[no - 1].right + 1) % 4 });
  };
  const playOn = async (anaRight: boolean, biaRight: boolean) => {
    while (view(ana).phase !== "game_over") {
      if (view(ana).phase === "question") {
        await answer(ana, anaRight);
        await answer(bia, biaRight);
      }
      await wait(500);
    }
  };
  return { h, ana, bia, zeca, quiz, answer, playOn };
}

describe("sala da Trivia", () => {
  it("antes de abrir, a resposta certa, a escolha dos outros e as próximas perguntas não saem do servidor", async () => {
    const { h, ana, bia, zeca, quiz, answer } = await match();
    await answer(ana, true);
    const chosen = quiz[0].right;
    for (const c of [bia, zeca]) {
      const raw = JSON.stringify(c.sent);
      for (const key of ["quiz", "plan", "used", "openedAt"]) expect(raw).not.toContain(`"${key}":`);
      for (const q of quiz.slice(1)) expect(raw).not.toContain(JSON.stringify(q.text));
      for (const m of c.sent.filter((x) => x.type === "state")) {
        const s = m.state as TriviaView;
        expect(s.right).toBeNull();
        for (const p of s.players) expect([p.choice, p.ms, p.gain, p.score]).toEqual([null, null, 0, 0]);
      }
      expect(view(c).players.find((p) => p.id === "ana")!.answered).toBe(true);
    }
    expect(view(ana).players.find((p) => p.id === "ana")!.choice).toBe(chosen);

    await answer(bia, false);
    await wait(TIMING.CLOSE_MS);
    for (const c of [ana, bia, zeca]) {
      expect(view(c)).toMatchObject({ phase: "reveal", right: chosen });
      expect(view(c).players.find((p) => p.id === "ana")!.choice).toBe(chosen);
      for (const q of quiz.slice(1)) expect(JSON.stringify(c.sent)).not.toContain(JSON.stringify(q.text));
    }
    expect(saved(h).players.find((p) => p.id === "bia")!.score).toBe(0);
  });

  it("no prepare-se só o tema aparece", async () => {
    const h = makeHarness(TriviaRoom, { game: "trivia" });
    const [ana, bia] = [await h.connect("ana"), await h.connect("bia")];
    await h.say(ana, { type: "join" });
    await h.say(bia, { type: "join" });
    await h.say(ana, { type: "start" });
    const [q] = saved(h).quiz;
    expect(view(ana)).toMatchObject({ phase: "ready", theme: q.theme, question: null });
    expect(JSON.stringify(ana.sent)).not.toContain(JSON.stringify(q.text));
  });

  it("quem assiste não responde nem apressa, e só o host mexe nos ajustes", async () => {
    const { h, zeca, bia } = await match();
    await h.say(zeca, { type: "answer", no: 1, option: 0 });
    expect(zeca.last("error")).toMatchObject({ error: "not_in_match" });
    await h.say(zeca, { type: "next", no: 1 });
    expect(zeca.last("error")).toMatchObject({ error: "not_in_match" });
    await h.say(bia, { type: "set_count", count: 20 });
    expect(bia.last("error")).toMatchObject({ error: "not_host" });
  });

  it("vitória: o histórico leva o nome e os pontos de cada um", async () => {
    const { ana, playOn } = await match();
    await playOn(false, true);
    expect(history).toHaveLength(1);
    const v = view(ana);
    expect(history[0]).toMatchObject({ room_id: "TRIVIA:ABCD", winner_name: "bia" });
    expect(history[0].players_summary).toEqual(v.standings!.map((s) => ({ name: s.name, score: s.score })));
    expect(v.standings![0].hits).toBe(5);
  });

  it("empate no primeiro lugar entra no histórico como Empate", async () => {
    const { ana, playOn } = await match();
    await playOn(false, false);
    expect(view(ana).winnerId).toBeNull();
    expect(history[0]).toMatchObject({ winner_name: "Empate", players_summary: [{ score: 0 }, { score: 0 }] });
  });

  it("recarregar no meio devolve a minha resposta e o placar", async () => {
    const { h, ana, bia, quiz, answer } = await match();
    await answer(ana, true);
    h.drop(ana);
    const back = await h.connect("ana");
    await h.say(back, { type: "join" });
    expect(view(back)).toMatchObject({ phase: "question", no: 1 });
    expect(view(back).players.find((p) => p.id === "ana")).toMatchObject({ choice: quiz[0].right, connected: true });
    await h.say(back, { type: "answer", no: 1, option: (quiz[0].right + 1) % 4 });
    expect(back.last("error")).toMatchObject({ error: "already_answered" });
    await answer(bia, true);
    await wait(TIMING.CLOSE_MS);
    expect(view(back).players.every((p) => p.gain > 0)).toBe(true);
  });

  it("o estado guardado continua leve mesmo depois de a sala usar o banco inteiro", async () => {
    const { h } = await match();
    const all = THEMES.flatMap((t) => BANK[t].map((q) => q.id));
    expect(JSON.stringify({ ...saved(h), used: all }).length).toBeLessThan(40_000);
  });
});
