import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/testing/clock";
import { BANK } from "./bank";
import { POINTS, THEMES, TIMING, type ThemeId, pointsFor } from "./config";
import {
  type TriviaPlayer,
  type TriviaResult,
  type TriviaState,
  BOT_KNOWS,
  advance,
  allReady,
  answer,
  askNext,
  botPlan,
  buildQuiz,
  closeQuestion,
  createLobby,
  leaderOf,
  newPlayer,
  openQuestion,
  returnToLobby,
  setCount,
  setSeconds,
  setThemes,
  startGame,
  toView,
  waitingFor,
  wantedDifficulty,
} from "./engine";

const must = (r: TriviaResult): TriviaState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const seat = (id: string, over: Partial<TriviaPlayer> = {}): TriviaPlayer => ({ ...newPlayer({ id, name: id, connected: true }), ...over });
const lobby = (ids = ["ana", "bia"], over: Partial<TriviaState> = {}): TriviaState => ({ ...createLobby(), players: ids.map((id) => seat(id)), hostId: ids[0], ...over });
/** A match on its first open question (opened at 0). */
const open = (ids?: string[], over?: Partial<TriviaState>) => must(openQuestion(must(startGame(lobby(ids, over), mulberry32(1), 0)), mulberry32(2), 0));
const right = (s: TriviaState) => s.quiz[s.no - 1].right;
const wrong = (s: TriviaState) => (right(s) + 1) % 4;
const player = (s: TriviaState, id: string) => s.players.find((p) => p.id === id)!;
/** Answers for everybody and closes. `how`: ms of a right answer, or null = wrong. */
function round(s: TriviaState, how: Record<string, number | null>): TriviaState {
  let next = s;
  for (const [id, ms] of Object.entries(how)) next = must(answer(next, id, next.no, ms === null ? wrong(next) : right(next), ms ?? 1000));
  return must(closeQuestion(next, 0));
}
const toNext = (s: TriviaState) => must(openQuestion(must(advance(must(advance(s, 0)), 0)), mulberry32(3), 0));

describe("ajustes da sala", () => {
  it("temas: qualquer grupo, sem repetir e na ordem do catálogo; nenhum ou desconhecido não vale", () => {
    expect(must(setThemes(lobby(), ["musica", "brasil", "musica"])).themes).toEqual(["brasil", "musica"]);
    expect(setThemes(lobby(), [])).toEqual({ ok: false, error: "no_theme" });
    for (const bad of [["política"], "brasil", null, [1]]) expect(setThemes(lobby(), bad)).toEqual({ ok: false, error: "bad_themes" });
  });
  it("quantas perguntas e quantos segundos: só as opções da tela, e só antes de começar", () => {
    expect(must(setCount(lobby(), 20)).count).toBe(20);
    expect(must(setSeconds(lobby(), 10)).seconds).toBe(10);
    expect(setCount(lobby(), 7)).toEqual({ ok: false, error: "bad_count" });
    expect(setSeconds(lobby(), 1)).toEqual({ ok: false, error: "bad_seconds" });
    const s = open();
    for (const r of [setThemes(s, ["brasil"]), setCount(s, 5), setSeconds(s, 10)]) expect(r).toEqual({ ok: false, error: "not_in_lobby" });
  });
});

describe("escolha das perguntas", () => {
  it("não repete, respeita os temas, reveza e embaralha as opções sem perder a certa", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const themes: ThemeId[] = ["brasil", "ciencia", "telas"];
      const { quiz } = buildQuiz(themes, 20, [], mulberry32(seed));
      expect(new Set(quiz.map((q) => q.id)).size).toBe(20);
      for (const [i, q] of quiz.entries()) {
        const source = BANK[q.theme].find((x) => x.id === q.id)!;
        expect(q.options[q.right]).toBe(source.right);
        expect([...q.options].sort()).toEqual([source.right, ...source.wrong].sort());
        if (i > 0) expect(q.theme).not.toBe(quiz[i - 1].theme);
      }
      const per = themes.map((t) => quiz.filter((q) => q.theme === t).length);
      expect(Math.max(...per) - Math.min(...per)).toBeLessThanOrEqual(1);
    }
  });

  it("a posição da certa varia (não dá pra chutar sempre a mesma letra)", () => {
    const at = [0, 0, 0, 0];
    for (let seed = 1; seed <= 60; seed++) for (const q of buildQuiz(THEMES, 20, [], mulberry32(seed)).quiz) at[q.right]++;
    for (const n of at) expect(n / 1200).toBeGreaterThan(0.2);
  });

  it("vai ficando mais difícil", () => {
    expect([0, 1, 2, 3, 4].map((i) => wantedDifficulty(i, 5))).toEqual([1, 1, 2, 2, 3]);
    for (let seed = 1; seed <= 20; seed++) {
      const { quiz } = buildQuiz(THEMES, 10, [], mulberry32(seed));
      expect(quiz.map((q) => q.difficulty)).toEqual([1, 1, 1, 1, 2, 2, 2, 2, 3, 3]);
    }
  });

  it("na mesma sala só repete depois que o tema acaba, e nunca dentro da mesma partida", () => {
    const total = BANK.historia.length;
    const rng = mulberry32(5);
    let used: string[] = [];
    const asked: string[] = [];
    for (let match = 0; match < 6; match++) {
      const r = buildQuiz(["historia"], 20, used, rng);
      expect(new Set(r.quiz.map((q) => q.id)).size).toBe(20);
      used = r.used;
      asked.push(...r.quiz.map((q) => q.id));
      const first = asked.slice(0, total);
      expect(new Set(first).size).toBe(first.length);
    }
    expect(asked.length).toBeGreaterThan(total);
  });

  it("um tema que acaba não libera as perguntas dos outros", () => {
    const usedBefore = [...BANK.musica.map((q) => q.id), "brasil-0"];
    const { quiz, used } = buildQuiz(["musica"], 5, usedBefore, mulberry32(1));
    expect(quiz).toHaveLength(5);
    expect(used).toContain("brasil-0");
    expect(used.filter((id) => id.startsWith("musica-"))).toHaveLength(5);
  });
});

describe("pontos", () => {
  it("de 1000 na hora a 500 no último instante", () => {
    expect(pointsFor(0, 15_000, 1, false)).toBe(1000);
    expect(pointsFor(7_500, 15_000, 1, false)).toBe(750);
    expect(pointsFor(15_000, 15_000, 1, false)).toBe(500);
    expect(pointsFor(99_000, 15_000, 1, false)).toBe(500);
  });
  it("sequência: 50 a mais por acerto seguido, até 200; a última pergunta vale o dobro de tudo", () => {
    expect([1, 2, 3, 4, 5, 6, 12].map((n) => pointsFor(0, 10_000, n, false) - POINTS.MAX)).toEqual([0, 50, 100, 150, 200, 200, 200]);
    expect(pointsFor(5_000, 10_000, 3, true)).toBe((750 + 100) * 2);
  });

  it("numa partida: certo soma, errado ou sem resposta não soma e zera a sequência", () => {
    let s = round(open(["ana", "bia", "caio"]), { ana: 0, bia: null });
    expect(s.phase).toBe("reveal");
    expect(["ana", "bia", "caio"].map((id) => [player(s, id).gain, player(s, id).streak, player(s, id).hits])).toEqual([[1000, 1, 1], [0, 0, 0], [0, 0, 0]]);
    s = round(toNext(s), { ana: 7_500, bia: 0 });
    expect([player(s, "ana").gain, player(s, "ana").score, player(s, "ana").bestStreak]).toEqual([800, 1800, 2]);
    s = round(toNext(s), { ana: null, bia: 3_000 });
    expect([player(s, "ana").streak, player(s, "ana").bestStreak, player(s, "ana").score]).toEqual([0, 2, 1800]);
    expect([player(s, "bia").gain, player(s, "bia").fastest]).toEqual([950, 0]);
  });

  it("a última pergunta vale o dobro", () => {
    const s = open(["ana", "bia"], { count: 5 });
    const last = round({ ...s, no: 5 }, { ana: 0, bia: null });
    expect(player(last, "ana").gain).toBe(2000);
  });
});

describe("responder", () => {
  it("a primeira resposta vale; a segunda, a atrasada, a de outra pergunta e a torta não", () => {
    const s = must(answer(open(), "ana", 1, 2, 900));
    expect(answer(s, "ana", 1, 3, 1000)).toEqual({ ok: false, error: "already_answered" });
    expect(answer(s, "bia", 2, 0, 1000)).toEqual({ ok: false, error: "too_late" });
    expect(answer(s, "bia", 1, 0, 15_001)).toEqual({ ok: false, error: "too_late" });
    for (const bad of [-1, 4, 1.5, NaN, "0" as never, null as never]) expect(answer(s, "bia", 1, bad, 1000)).toEqual({ ok: false, error: "bad_option" });
    expect(answer(s, "zeca", 1, 0, 1000)).toEqual({ ok: false, error: "not_in_match" });
    expect(answer(must(closeQuestion(s, 0)), "bia", 1, 0, 1000)).toEqual({ ok: false, error: "too_late" });
    expect(player(s, "ana")).toMatchObject({ choice: 2, ms: 900 });
  });
  it("a pergunta espera quem está conectado e ainda não respondeu", () => {
    const s = must(answer(open(["ana", "bia", "caio"]), "ana", 1, 0, 1));
    expect(waitingFor(s).map((p) => p.id)).toEqual(["bia", "caio"]);
    const gone = { ...s, players: s.players.map((p) => (p.id === "caio" ? { ...p, connected: false } : p)) };
    expect(waitingFor(gone).map((p) => p.id)).toEqual(["bia"]);
    expect(waitingFor(must(closeQuestion(s, 0)))).toEqual([]);
  });
});

describe("ritmo", () => {
  it("prepare-se, pergunta, resposta, classificação, próxima", () => {
    let s = must(startGame(lobby(), mulberry32(1), 100));
    expect([s.phase, s.no, s.deadline]).toEqual(["ready", 1, 100 + TIMING.FIRST_READY_MS]);
    expect(advance(s, 0)).toEqual({ ok: false, error: "not_now" });
    s = must(openQuestion(s, mulberry32(1), 5_000));
    expect([s.phase, s.openedAt, s.deadline]).toEqual(["question", 5_000, 20_000]);
    s = must(closeQuestion(s, 9_000));
    expect([s.phase, s.deadline]).toEqual(["reveal", 9_000 + TIMING.REVEAL_MS]);
    s = must(advance(s, 20_000));
    expect([s.phase, s.deadline]).toEqual(["ranking", 20_000 + TIMING.RANKING_MS]);
    s = must(advance(s, 30_000));
    expect([s.phase, s.no, s.players.every((p) => p.choice === null && p.gain === 0)]).toEqual(["ready", 2, true]);
  });

  it("todo mundo pediu pra seguir: pula a classificação; bots e quem caiu não contam", () => {
    const base = round(open(["ana", "bia", "bot:1"]), { ana: 0 });
    const s = { ...base, players: base.players.map((p) => (p.id === "bot:1" ? { ...p, bot: "easy" as const } : p)) };
    const one = must(askNext(s, "ana", 1));
    expect(allReady(one)).toBe(false);
    expect(must(askNext(one, "ana", 1))).toBe(one);
    expect(must(askNext(one, "bia", 2))).toBe(one);
    expect(askNext(one, "zeca", 1)).toEqual({ ok: false, error: "not_in_match" });
    const both = must(askNext(one, "bia", 1));
    expect(allReady(both)).toBe(true);
    expect(must(advance(both, 0)).phase).toBe("ready");
    expect(allReady({ ...one, players: one.players.map((p) => (p.id === "bia" ? { ...p, connected: false } : p)) })).toBe(true);
    expect(allReady({ ...s, players: s.players.map((p) => ({ ...p, connected: !!p.bot })) })).toBe(false);
  });

  it("fim: classificação em ordem e quem fez mais pontos ganha", () => {
    const s = open(["ana", "bia", "caio"], { count: 5 });
    const end = must(advance(round({ ...s, no: 5 }, { ana: null, bia: 0, caio: 9_000 }), 0));
    expect([end.phase, end.winnerId, end.standings!.map((x) => x.name)]).toEqual(["game_over", "bia", ["bia", "caio", "ana"]]);
    expect(end.standings![0]).toEqual({ playerId: "bia", name: "bia", score: 2000, hits: 1, bestStreak: 1, fastest: 0 });
  });

  it("empate no primeiro lugar, ou ninguém com pontos: não tem vencedor", () => {
    const s = open(["ana", "bia", "caio"], { count: 5 });
    expect(must(advance(round({ ...s, no: 5 }, { ana: 500, bia: 500, caio: null }), 0)).winnerId).toBeNull();
    expect(must(advance(round({ ...s, no: 5 }, { ana: null, bia: null }), 0)).winnerId).toBeNull();
    expect(leaderOf([{ id: "a", score: 5 }, { id: "b", score: 9 }])).toBe("b");
    expect(leaderOf([])).toBeNull();
  });

  it("os eventos contam quem acertou, sequências e troca de líder", () => {
    let s = round(open(), { ana: 0, bia: 3_000 });
    expect(s.events).toEqual([{ t: "reveal", no: 1, answer: s.quiz[0].options[s.quiz[0].right], hits: [{ p: "ana", gain: 1000 }, { p: "bia", gain: 900 }] }, { t: "lead", p: "ana" }]);
    s = round(toNext(s), { ana: 0, bia: null });
    expect(s.events.map((e) => e.t)).toEqual(["reveal"]);
    s = round(toNext(s), { ana: 0, bia: null });
    expect(s.events).toContainEqual({ t: "streak", p: "ana", n: 3 });
  });

  it("revanche: volta pra sala com os mesmos ajustes, sem os pontos e lembrando o que já caiu", () => {
    const s = open(["ana", "bia"], { count: 5, seconds: 10, themes: ["musica"] });
    const back = returnToLobby({ ...s, phase: "game_over", players: s.players.map((p) => (p.id === "ana" ? { ...p, connected: false } : { ...p, score: 9 })) });
    expect(back).toMatchObject({ phase: "lobby", count: 5, seconds: 10, themes: ["musica"], hostId: "bia", quiz: [], standings: null });
    expect(back.players.map((p) => [p.id, p.score])).toEqual([["bia", 0]]);
    const again = must(startGame({ ...back, players: [...back.players, seat("ana")] }, mulberry32(1), 0));
    expect(again.quiz.some((q) => s.quiz.some((x) => x.id === q.id))).toBe(false);
  });
});

describe("bots", () => {
  const q = buildQuiz(["brasil"], 5, [], mulberry32(1)).quiz;
  it("acertam conforme o nível e a dificuldade", () => {
    for (const level of ["easy", "medium", "hard"] as const) {
      for (const d of [1, 2, 3] as const) {
        const rng = mulberry32(d * 7);
        const question = { ...q[0], difficulty: d };
        let hits = 0;
        for (let i = 0; i < 4000; i++) if (botPlan(question, level, 15_000, rng).choice === question.right) hits++;
        expect(Math.abs(hits / 4000 - BOT_KNOWS[level][d - 1])).toBeLessThan(0.03);
      }
    }
  });
  it("leem antes de responder e nunca passam do tempo; o difícil é mais rápido", () => {
    const mean = (level: "easy" | "hard", total: number) => {
      const rng = mulberry32(9);
      let sum = 0;
      for (let i = 0; i < 500; i++) {
        const { ms, choice } = botPlan(q[i % 5], level, total, rng);
        expect(ms).toBeGreaterThan(1500);
        expect(ms).toBeLessThan(total);
        expect([0, 1, 2, 3]).toContain(choice);
        sum += ms;
      }
      return sum / 500;
    };
    for (const total of [10_000, 15_000, 20_000]) expect(mean("hard", total)).toBeLessThan(mean("easy", total));
  });
});

describe("o que cada um vê", () => {
  const secretKeys = ["quiz", "plan", "used", "openedAt"];
  it("na pergunta: só a minha escolha; dos outros, só que já responderam", () => {
    const s = must(answer(must(answer(open(["ana", "bia", "caio"]), "ana", 1, 2, 800)), "bia", 1, 3, 900));
    for (const who of ["ana", "bia", "caio", "zeca", null]) {
      const v = toView(s, who);
      for (const k of secretKeys) expect(Object.keys(v)).not.toContain(k);
      expect(v.right).toBeNull();
      expect(v.question!.text).toBe(s.quiz[0].text);
      expect(v.players.map((p) => p.answered)).toEqual([true, true, false]);
      expect(v.players.map((p) => p.choice)).toEqual([who === "ana" ? 2 : null, who === "bia" ? 3 : null, null]);
      expect(v.players.map((p) => p.ms)).toEqual([who === "ana" ? 800 : null, who === "bia" ? 900 : null, null]);
      expect(v.players.map((p) => p.score)).toEqual([0, 0, 0]);
    }
  });
  it("no prepare-se: o tema, mas não a pergunta; depois de fechar, tudo aberto", () => {
    const start = must(startGame(lobby(), mulberry32(1), 0));
    expect(toView(start, "ana")).toMatchObject({ theme: start.quiz[0].theme, question: null, right: null });
    const s = round(open(), { ana: 0, bia: null });
    const v = toView(s, null);
    expect(v.right).toBe(s.quiz[0].right);
    expect(v.players.map((p) => p.choice)).toEqual([right(s), wrong(s)]);
    expect(toView(must(advance(must(advance(s, 0)), 0)), "ana")).toMatchObject({ no: 2, question: null, right: null });
    expect(toView(lobby(), "ana")).toMatchObject({ theme: null, question: null });
  });
});
