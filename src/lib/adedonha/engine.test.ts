import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { CATALOG, DEFAULT_CATEGORIES, HARD_LETTERS, MAX_ANSWER_CHARS, answerKey, checkAnswer, cleanAnswer, firstLetter, letterPool } from "./categories";
import {
  ADEDONHA_VERSION,
  MAX_PLAYERS,
  activeCategories,
  addCustomCategory,
  advanceRound,
  allReady,
  beginWriting,
  callStop,
  canStart,
  computeStandings,
  createLobby,
  drawLetter,
  finishReview,
  isAnnulled,
  joinLobby,
  lockAnswers,
  removeCustomCategory,
  removePlayer,
  returnToLobby,
  scoreRound,
  setHardLetters,
  setPlayerConnected,
  setReady,
  setRounds,
  setSeconds,
  startGame,
  submitAnswers,
  timeUp,
  toView,
  toggleCategory,
  toggleFlag,
} from "./engine";
import { TIMING } from "./timing";
import { ids, lobby, must, reviewing, writing } from "./testKit";

const rng = () => mulberry32(7);
const table = (s: ReturnType<typeof reviewing>) => scoreRound(s.round!, s.players.map((p) => p.id), s.categories);

describe("texto das respostas", () => {
  it("a primeira letra ignora acento e maiúscula: É vale pra E, Ç pra C, á pra A", () => {
    expect(firstLetter("Évora")).toBe("E");
    expect(firstLetter("çapato")).toBe("C");
    expect(checkAnswer("Évora", "E")).toBe("ok");
    expect(checkAnswer("élefante", "E")).toBe("ok");
    expect(checkAnswer("Ônibus", "O")).toBe("ok");
    expect(checkAnswer("árvore", "a")).toBe("ok");
    expect(checkAnswer("Ñandu", "N")).toBe("ok");
  });

  it("letra errada, vazio e só pontuação", () => {
    expect(checkAnswer("Macaco", "B")).toBe("letter");
    expect(checkAnswer("", "B")).toBe("empty");
    expect(checkAnswer("   ", "B")).toBe("empty");
    expect(checkAnswer(undefined, "B")).toBe("empty");
    expect(checkAnswer("!!!", "B")).toBe("empty");
    // leading punctuation is skipped; a digit counts as the first character
    expect(checkAnswer('"Banana"', "B")).toBe("ok");
    expect(checkAnswer("7 Belo", "S")).toBe("letter");
  });

  it("a chave de comparação ignora maiúscula, acento, pontuação e espaços", () => {
    expect(answerKey("São Paulo")).toBe(answerKey("sao   paulo!"));
    expect(answerKey("Pão-de-queijo")).toBe(answerKey("pao de queijo"));
    expect(answerKey("MAÇÃ")).toBe(answerKey("maca"));
    expect(answerKey("Macaco")).not.toBe(answerKey("Macaca"));
  });

  it("o servidor guarda a resposta sem espaço sobrando e com até 40 caracteres", () => {
    expect(cleanAnswer("  Bola  ")).toBe("Bola");
    expect(cleanAnswer("a".repeat(60))).toHaveLength(MAX_ANSWER_CHARS);
    expect(cleanAnswer("x\u0007y")).toBe("xy");
  });
});

describe("lobby", () => {
  it("até 10 pessoas; quem chega depois da partida começar fica assistindo", () => {
    const full = lobby(ids(MAX_PLAYERS));
    expect(MAX_PLAYERS).toBe(10);
    expect(joinLobby(full, { id: "z", name: "Z" })).toEqual({ ok: false, error: "room_full" });
    const playing = writing();
    expect(joinLobby(playing, { id: "z", name: "Z" })).toEqual({ ok: false, error: "game_in_progress" });
    // someone who was already at the table comes back
    expect(joinLobby(setPlayerConnected(playing, "b", false), { id: "b", name: "B" }).ok).toBe(true);
  });

  it("o primeiro é o host; sair do lobby passa o posto; na partida sair só desconecta", () => {
    let s = lobby(["ana", "bia"]);
    expect(s.hostId).toBe("ana");
    s = removePlayer(s, "ana");
    expect(s.hostId).toBe("bia");
    const g = removePlayer(writing(), "b");
    expect(g.players).toHaveLength(3);
    expect(g.players[1].connected).toBe(false);
  });

  it("começa com as 8 categorias padrão, 5 rodadas, 120 s e sem letras difíceis", () => {
    const s = createLobby();
    expect(s.version).toBe(ADEDONHA_VERSION);
    expect(s.settings.selected).toEqual(DEFAULT_CATEGORIES);
    expect(activeCategories(s.settings).map((c) => c.label)).toEqual(["Nome", "Cidade/Estado/País (CEP)", "Animal", "Fruta/Legume/Verdura", "Cor", "Objeto", "Profissão", "Marca"]);
    expect(s.settings.rounds).toBe(5);
    expect(s.settings.seconds).toBe(120);
    expect(s.settings.hardLetters).toBe(false);
    expect(CATALOG).toHaveLength(12);
  });

  it("categorias: entre 3 e 12 marcadas", () => {
    let s = lobby(ids(2)); // nome, animal, cor
    expect(toggleCategory(s, "nome")).toEqual({ ok: false, error: "min_categories" });
    expect(toggleCategory(s, "nada")).toEqual({ ok: false, error: "unknown_category" });
    for (const c of CATALOG) if (!s.settings.selected.includes(c.id)) s = must(toggleCategory(s, c.id)).state;
    expect(s.settings.selected).toHaveLength(12);
    s = must(toggleCategory(s, "mse")).state;
    expect(s.settings.selected).toHaveLength(11);
    s = must(addCustomCategory(s, "Time de futebol")).state;
    expect(s.settings.selected).toHaveLength(12);
    expect(toggleCategory(s, "mse")).toEqual({ ok: false, error: "max_categories" });
    expect(toggleCategory(writing(), "mse")).toEqual({ ok: false, error: "not_in_lobby" });
  });

  it("categorias próprias: até 4, até 24 caracteres, sem repetir nome; dá pra tirar", () => {
    let s = lobby(ids(2));
    expect(addCustomCategory(s, "   ")).toEqual({ ok: false, error: "bad_category" });
    expect(addCustomCategory(s, "x".repeat(25))).toEqual({ ok: false, error: "bad_category" });
    expect(addCustomCategory(s, "animal")).toEqual({ ok: false, error: "duplicate_category" });
    expect(addCustomCategory(s, "MSÉ")).toEqual({ ok: false, error: "duplicate_category" });
    s = must(addCustomCategory(s, "  Time   de futebol ")).state;
    expect(s.settings.custom).toEqual([{ id: "custom1", label: "Time de futebol", short: "Time de futebol" }]);
    expect(s.settings.selected).toContain("custom1");
    expect(addCustomCategory(s, "time de FUTEBOL")).toEqual({ ok: false, error: "duplicate_category" });
    for (const label of ["Banda", "Carro", "Doce"]) s = must(addCustomCategory(s, label)).state;
    expect(addCustomCategory(s, "Esporte")).toEqual({ ok: false, error: "max_custom" });
    s = must(removeCustomCategory(s, "custom2")).state;
    expect(s.settings.custom.map((c) => c.id)).toEqual(["custom1", "custom3", "custom4"]);
    expect(s.settings.selected).not.toContain("custom2");
    // an id is never reused
    s = must(addCustomCategory(s, "Esporte")).state;
    expect(s.settings.custom.map((c) => c.id)).toEqual(["custom1", "custom3", "custom4", "custom5"]);
    expect(removeCustomCategory(s, "nome")).toEqual({ ok: false, error: "unknown_category" });
  });

  it("tirar uma categoria própria não pode deixar menos de 3 marcadas", () => {
    let s = must(addCustomCategory(lobby(ids(2)), "Banda")).state;
    s = must(toggleCategory(s, "nome")).state; // animal, cor, custom1
    expect(removeCustomCategory(s, "custom1")).toEqual({ ok: false, error: "min_categories" });
  });

  it("rodadas 3/5/8/10, tempo 60/90/120/180 e letras difíceis, só no lobby", () => {
    const s = lobby(ids(2));
    for (const n of [3, 5, 8, 10]) expect(must(setRounds(s, n)).state.settings.rounds).toBe(n);
    for (const n of [0, 4, 6, 12]) expect(setRounds(s, n)).toEqual({ ok: false, error: "bad_rounds" });
    for (const n of [60, 90, 120, 180]) expect(must(setSeconds(s, n)).state.settings.seconds).toBe(n);
    for (const n of [30, 100, 240]) expect(setSeconds(s, n)).toEqual({ ok: false, error: "bad_seconds" });
    expect(must(setHardLetters(s, true)).state.settings.hardLetters).toBe(true);
    expect(setRounds(writing(), 3)).toEqual({ ok: false, error: "not_in_lobby" });
  });

  it("precisa de 2 pessoas pra começar", () => {
    expect(canStart(lobby(["a"]))).toBe(false);
    expect(startGame(lobby(["a"]), rng())).toEqual({ ok: false, error: "not_enough_players" });
    expect(canStart(lobby(ids(2)))).toBe(true);
  });
});

describe("letras", () => {
  it("K, W, X e Y ficam fora do sorteio por padrão; com letras difíceis entram", () => {
    expect(letterPool(false)).toHaveLength(22);
    for (const l of HARD_LETTERS) expect(letterPool(false)).not.toContain(l);
    expect(letterPool(true)).toHaveLength(26);
    const r = mulberry32(3);
    for (let i = 0; i < 300; i++) expect(HARD_LETTERS).not.toContain(drawLetter([], false, r));
    const seen = new Set<string>();
    for (let i = 0; i < 600; i++) seen.add(drawLetter([], true, r));
    for (const l of HARD_LETTERS) expect(seen.has(l)).toBe(true);
  });

  it("uma letra nunca se repete na partida", () => {
    const r = mulberry32(11);
    const used: string[] = [];
    for (let i = 0; i < 22; i++) used.push(drawLetter(used, false, r));
    expect(new Set(used).size).toBe(22);
  });

  it("começar: sorteia a letra da rodada 1 (escondida enquanto sorteia) e congela as categorias", () => {
    const s = must(startGame(lobby(ids(3)), rng(), 1000)).state;
    expect(s.phase).toBe("drawing");
    expect(s.roundNo).toBe(1);
    expect(s.deadline).toBe(1000 + TIMING.DRAW_MS);
    expect(s.categories.map((c) => c.id)).toEqual(["nome", "animal", "cor"]);
    expect(s.usedLetters).toEqual([s.round!.letter]);
    const v = toView(s, "a");
    expect(v.letter).toBeNull();
    expect(v.usedLetters).toEqual([]);
    expect(JSON.stringify(v.events)).not.toContain(s.round!.letter + '"');
    const w = must(beginWriting(s, 4000)).state;
    expect(w.phase).toBe("writing");
    expect(w.deadline).toBe(4000 + 120_000);
    expect(toView(w, "a").letter).toBe(s.round!.letter);
    expect(w.events).toEqual([{ t: "round", n: 1, letter: s.round!.letter }]);
  });
});

describe("escrever", () => {
  it("guarda as respostas de cada um (aparadas, até 40 caracteres) e só as categorias da partida", () => {
    const s0 = writing({ letter: "B" });
    const s1 = must(submitAnswers(s0, "a", 1, { nome: "  Bia ", animal: "b".repeat(50), outra: "x" })).state;
    expect(s1.round!.answers.a).toEqual({ nome: "Bia", animal: "b".repeat(40) });
    // only the keys sent change; empty clears the field
    const s2 = must(submitAnswers(s1, "a", 1, { nome: "" })).state;
    expect(s2.round!.answers.a).toEqual({ animal: "b".repeat(40) });
    // nothing changed = the same state
    expect(must(submitAnswers(s2, "a", 1, { animal: "b".repeat(40) })).state).toBe(s2);
  });

  it("recusa rodada errada, quem não está na mesa e formato errado", () => {
    const s = writing();
    expect(submitAnswers(s, "a", 2, { nome: "x" })).toEqual({ ok: false, error: "stale_round" });
    expect(submitAnswers(s, "z", 1, { nome: "x" })).toEqual({ ok: false, error: "not_in_game" });
    expect(submitAnswers(s, "a", 1, { nome: 5 })).toEqual({ ok: false, error: "bad_answers" });
    expect(submitAnswers(s, "a", 1, null as never)).toEqual({ ok: false, error: "bad_answers" });
  });

  it("STOP só com tudo preenchido (o servidor confere a cópia dele)", () => {
    const s = writing({ letter: "B", answers: { a: { nome: "Bia", animal: "Baleia" } } });
    expect(callStop(s, "a", 1, 0)).toEqual({ ok: false, error: "not_all_filled" });
    // a field with only spaces is not filled
    const blank = { ...s, round: { ...s.round!, answers: { a: { nome: "Bia", animal: "Baleia", cor: "   " } } } };
    expect(callStop(blank, "a", 1, 0)).toEqual({ ok: false, error: "not_all_filled" });
    // an answer with the wrong letter still counts as filled
    const full = must(submitAnswers(s, "a", 1, { cor: "Roxo" })).state;
    const stopped = must(callStop(full, "a", 1, 5000)).state;
    expect(stopped.phase).toBe("stopping");
    expect(stopped.round!.stoppedBy).toBe("a");
    expect(stopped.round!.stopReason).toBe("stop");
    expect(stopped.deadline).toBe(5000 + TIMING.GRACE_MS);
    expect(stopped.stats.a.stops).toBe(1);
    expect(stopped.events).toEqual([{ t: "stop", p: "a" }]);
    expect(callStop(stopped, "b", 1, 0)).toEqual({ ok: false, error: "already_stopped" });
  });

  it("no tempo de graça ainda aceita respostas; depois trava", () => {
    const s = must(timeUp(writing({ letter: "B" }), 0)).state;
    expect(s.phase).toBe("stopping");
    expect(s.round!.stopReason).toBe("time");
    const late = must(submitAnswers(s, "b", 1, { nome: "Beto" })).state;
    expect(late.round!.answers.b.nome).toBe("Beto");
    const review = must(lockAnswers(late, 0)).state;
    expect(review.phase).toBe("review");
    expect(review.deadline).toBe(TIMING.REVIEW_MS);
    expect(submitAnswers(review, "b", 1, { nome: "Bruno" })).toEqual({ ok: false, error: "answers_locked" });
  });
});

describe("segredo das respostas", () => {
  it("escrevendo, cada um recebe só as suas e, dos outros, quantas preencheu", () => {
    const s = writing({ letter: "B", answers: { a: { nome: "Bianca", animal: "Baleia" }, b: { nome: "Beto" } } });
    const va = toView(s, "a");
    expect(va.myAnswers).toEqual({ nome: "Bianca", animal: "Baleia" });
    expect(va.board).toBeNull();
    expect(va.players.map((p) => p.filled)).toEqual([2, 1, 0]);
    expect(JSON.stringify(toView(s, "a"))).not.toContain("Beto");
    expect(JSON.stringify(toView(s, "b"))).not.toContain("Bianca");
    const spectator = toView(s, null);
    expect(spectator.myAnswers).toBeNull();
    expect(JSON.stringify(spectator)).not.toMatch(/Bianca|Beto|Baleia/);
    expect(toView(s, "intruso").myAnswers).toBeNull();
  });

  it("na conferência todo mundo vê tudo", () => {
    const s = reviewing({ letter: "B", answers: { a: { nome: "Bianca" }, b: { nome: "Beto" } } });
    for (const who of ["a", "b", "c", null]) {
      const v = toView(s, who);
      expect(v.board!.a.nome.answer).toBe("Bianca");
      expect(v.board!.b.nome.answer).toBe("Beto");
      expect(v.myAnswers).toBeNull();
    }
  });
});

describe("pontuação", () => {
  it("única vale 10, repetida vale 5 (sem acento, maiúscula, pontuação nem espaço), inválida e vazia valem 0", () => {
    const s = reviewing({
      letter: "S",
      answers: {
        a: { nome: "Sara", animal: "Sapo", cor: "Salmão" },
        b: { nome: "sara!", animal: "Siri", cor: "Verde" },
        c: { nome: "Sônia", animal: "  SAPO " },
      },
    });
    const t = table(s);
    expect(t.a.nome.points).toBe(5);
    expect(t.b.nome.points).toBe(5);
    expect(t.c.nome.points).toBe(10);
    expect(t.a.animal.points).toBe(5);
    expect(t.c.animal.points).toBe(5);
    expect(t.b.animal.points).toBe(10);
    expect(t.a.cor.points).toBe(10);
    expect(t.b.cor).toMatchObject({ check: "letter", points: 0 });
    expect(t.c.cor).toMatchObject({ check: "empty", points: 0 });
    const done = must(finishReview(s, 0)).state;
    expect(done.round!.points).toEqual({ a: 20, b: 15, c: 15 });
    expect(done.players.map((p) => p.score)).toEqual([20, 15, 15]);
    expect(done.stats.a).toMatchObject({ tens: 1, fives: 2 });
    expect(done.results).toEqual([{ n: 1, letter: "S", points: { a: 20, b: 15, c: 15 }, stoppedBy: null }]);
  });

  it("acento não muda a letra: Érica vale pra E", () => {
    const t = table(reviewing({ letter: "E", answers: { a: { nome: "Érica" }, b: { nome: "Eduardo" } } }));
    expect(t.a.nome.points).toBe(10);
    expect(t.b.nome.points).toBe(10);
  });

  it("STOP não dá ponto extra", () => {
    const s0 = writing({ letter: "B", players: ids(2), answers: { a: { nome: "Bia", animal: "Boi", cor: "Bege" }, b: { nome: "Beto", animal: "Burro", cor: "Branco" } } });
    let s = must(callStop(s0, "a", 1, 0)).state;
    s = must(lockAnswers(s, 0)).state;
    s = must(finishReview(s, 0)).state;
    expect(s.round!.points).toEqual({ a: 30, b: 30 });
  });

  it("resposta anulada não conta como repetida pros outros", () => {
    const s = reviewing({ letter: "M", answers: { a: { animal: "Macaco" }, b: { animal: "macaco" }, c: { animal: "Mula" } }, flags: { b: { animal: ["a", "c"] } } });
    const t = table(s);
    expect(t.b.animal).toMatchObject({ annulled: true, points: 0 });
    expect(t.a.animal).toMatchObject({ repeated: false, points: 10 });
  });
});

describe("não vale: maioria dos OUTROS", () => {
  it("a conta: mais da metade de quem não é o autor; empate continua valendo", () => {
    // 2 at the table: 1 other, 1 flag annuls
    expect(isAnnulled(1, 2)).toBe(true);
    // 3 at the table: 2 others
    expect(isAnnulled(1, 3)).toBe(false);
    expect(isAnnulled(2, 3)).toBe(true);
    // 4 at the table: 3 others
    expect(isAnnulled(1, 4)).toBe(false);
    expect(isAnnulled(2, 4)).toBe(true);
    // 5 at the table: 4 others, 2 is a tie
    expect(isAnnulled(2, 5)).toBe(false);
    expect(isAnnulled(3, 5)).toBe(true);
    // 10 at the table: 9 others
    expect(isAnnulled(4, 10)).toBe(false);
    expect(isAnnulled(5, 10)).toBe(true);
  });

  it("mesa par (4): 1 de 3 não anula, 2 de 3 anulam", () => {
    const answers = { a: { animal: "Macaco" }, b: { animal: "Mico" }, c: { animal: "Mula" }, d: { animal: "Marreco" } };
    const one = table(reviewing({ players: ids(4), letter: "M", answers, flags: { a: { animal: ["b"] } } }));
    expect(one.a.animal).toMatchObject({ annulled: false, points: 10 });
    const two = table(reviewing({ players: ids(4), letter: "M", answers, flags: { a: { animal: ["b", "c"] } } }));
    expect(two.a.animal).toMatchObject({ annulled: true, points: 0 });
  });

  it("mesa ímpar (5): 2 de 4 é empate e vale; 3 de 4 anulam", () => {
    const answers = { a: { cor: "Magenta" } };
    const tie = table(reviewing({ players: ids(5), letter: "M", answers, flags: { a: { cor: ["b", "c"] } } }));
    expect(tie.a.cor).toMatchObject({ annulled: false, points: 10 });
    const three = table(reviewing({ players: ids(5), letter: "M", answers, flags: { a: { cor: ["b", "c", "d"] } } }));
    expect(three.a.cor.annulled).toBe(true);
  });

  it("o voto do próprio autor não conta (nem vindo de um estado montado à mão)", () => {
    const t = table(reviewing({ letter: "M", answers: { a: { cor: "Marrom" } }, flags: { a: { cor: ["a", "b"] } } }));
    expect(t.a.cor).toMatchObject({ flaggedBy: ["b"], annulled: false });
  });

  it("marcar e desmarcar: só a resposta dos outros, só a que vale por si só, só na conferência", () => {
    const s = reviewing({ letter: "M", answers: { a: { nome: "Mara", animal: "Gato" }, b: { nome: "Mel" } } });
    expect(toggleFlag(s, "a", 1, "a", "nome", true)).toEqual({ ok: false, error: "own_answer" });
    expect(toggleFlag(s, "b", 1, "a", "animal", true)).toEqual({ ok: false, error: "not_flaggable" });
    expect(toggleFlag(s, "b", 1, "a", "cor", true)).toEqual({ ok: false, error: "not_flaggable" });
    expect(toggleFlag(s, "b", 1, "a", "outra", true)).toEqual({ ok: false, error: "bad_flag" });
    expect(toggleFlag(s, "z", 1, "a", "nome", true)).toEqual({ ok: false, error: "not_in_game" });
    expect(toggleFlag(s, "b", 2, "a", "nome", true)).toEqual({ ok: false, error: "stale_round" });
    const on = must(toggleFlag(s, "b", 1, "a", "nome", true)).state;
    expect(on.round!.flags.a.nome).toEqual(["b"]);
    expect(must(toggleFlag(on, "b", 1, "a", "nome", true)).state).toBe(on);
    const view = toView(on, "b").board!.a.nome;
    expect(view).toMatchObject({ flags: 1, flaggedByMe: true, annulled: false });
    expect(toView(on, "c").board!.a.nome.flaggedByMe).toBe(false);
    const off = must(toggleFlag(on, "b", 1, "a", "nome", false)).state;
    expect(off.round!.flags.a.nome).toEqual([]);
    expect(toggleFlag(writing(), "b", 1, "a", "nome", true)).toEqual({ ok: false, error: "not_review" });
  });

  it("anulada vira estatística e evento", () => {
    const s = reviewing({ letter: "M", answers: { a: { cor: "Marrom" } }, flags: { a: { cor: ["b", "c"] } } });
    const done = must(finishReview(s, 0)).state;
    expect(done.stats.a.annulled).toBe(1);
    expect(done.events[0]).toEqual({ t: "annulled", p: "a", c: "cor" });
    expect(done.events.filter((e) => e.t === "scored")).toHaveLength(3);
  });
});

describe("pronto", () => {
  it("todo mundo conectado pronto; quem caiu não segura a conferência", () => {
    let s = reviewing();
    expect(allReady(s)).toBe(false);
    s = must(setReady(s, "a", 1, true)).state;
    s = must(setReady(s, "b", 1, true)).state;
    expect(allReady(s)).toBe(false);
    expect(toView(s, "c").players.map((p) => p.ready)).toEqual([true, true, false]);
    expect(allReady(setPlayerConnected(s, "c", false))).toBe(true);
    s = must(setReady(s, "b", 1, false)).state;
    expect(s.round!.ready).toEqual(["a"]);
    expect(setReady(s, "z", 1, true)).toEqual({ ok: false, error: "not_in_game" });
  });
});

describe("rodadas e fim", () => {
  it("depois do resultado vem outra letra (nunca repetida); depois da última, o fim", () => {
    let s = must(startGame(lobby(ids(2), { rounds: 3 }), rng(), 0)).state;
    const letters: string[] = [];
    for (let n = 1; n <= 3; n++) {
      expect(s.phase).toBe("drawing");
      expect(s.roundNo).toBe(n);
      letters.push(s.round!.letter);
      s = must(beginWriting(s, 0)).state;
      s = must(timeUp(s, 0)).state;
      s = must(lockAnswers(s, 0)).state;
      s = must(finishReview(s, 0)).state;
      expect(s.phase).toBe("results");
      s = must(advanceRound(s, rng(), 0)).state;
    }
    expect(new Set(letters).size).toBe(3);
    expect(s.phase).toBe("game_over");
    expect(s.standings).toHaveLength(2);
  });

  it("classificação: empate divide a posição", () => {
    const base = lobby(ids(4));
    const s = { ...base, players: base.players.map((p, i) => ({ ...p, score: [50, 70, 50, 70][i] })) };
    const st = computeStandings(s);
    expect(st.map((x) => [x.playerId, x.rank])).toEqual([
      ["b", 1],
      ["d", 1],
      ["a", 3],
      ["c", 3],
    ]);
  });

  it("revanche volta pro lobby com as mesmas configurações", () => {
    let s = must(addCustomCategory(lobby(ids(2), { rounds: 3, seconds: 60 }), "Banda")).state;
    s = must(startGame(s, rng(), 0)).state;
    const back = returnToLobby({ ...s, phase: "game_over" });
    expect(back.phase).toBe("lobby");
    expect(back.settings.rounds).toBe(3);
    expect(back.settings.custom.map((c) => c.label)).toEqual(["Banda"]);
    expect(back.usedLetters).toEqual([]);
    expect(back.round).toBeNull();
  });
});
