import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/testing/clock";
import { DECK_IDS, FACES, faceEmoji, isDeck } from "./decks";
import {
  BOT_PREFIX,
  MAX_PLAYERS,
  MemoriaState,
  PAIR_CHOICES,
  Result,
  addBot,
  canFlip,
  canStart,
  chooseFlip,
  createLobby,
  flip,
  joinLobby,
  passTurn,
  refreshClock,
  removePlayer,
  returnToLobby,
  setBotLevel,
  setDeck,
  setPairs,
  setPlayerConnected,
  settle,
  startGame,
  toView,
} from "./engine";
import { TIMING } from "./timing";

const ok = (r: Result): MemoriaState => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const err = (r: Result) => (r.ok ? "ok" : r.error);
const ctx = (now = 0, seed = 1) => ({ rng: mulberry32(seed), now });

const lobby = (...names: string[]) => names.reduce((s, id) => ok(joinLobby(s, { id, name: id })), createLobby());

/** Ana and Bia (and Caio), Ana's turn, with a board that is easy to follow: positions i and i+8 are a pair. */
function table(...names: string[]): MemoriaState {
  const s = ok(startGame({ ...lobby(...(names.length ? names : ["ana", "bia"])), pairs: 8 }, ctx()));
  return { ...s, turn: 0, board: Array.from({ length: 16 }, (_, i) => i % 8) };
}
const turnOf = (s: MemoriaState) => s.players[s.turn].id;
/** Two flips and the look at them. */
const play = (s: MemoriaState, id: string, a: number, b: number) => ok(settle(ok(flip(ok(flip(s, id, a, ctx())), id, b, ctx())), 0));

describe("baralhos", () => {
  it("24 figuras diferentes em cada um, e os azulejos são desenhados pela tela", () => {
    for (const d of DECK_IDS) {
      if (d === "azulejos") expect(faceEmoji(d, 3)).toBeNull();
      else expect(new Set(Array.from({ length: FACES }, (_, i) => faceEmoji(d, i))).size).toBe(FACES);
    }
    expect(Math.max(...PAIR_CHOICES)).toBe(FACES);
    expect([isDeck("bichos"), isDeck("toString"), isDeck(null)]).toEqual([true, false, false]);
  });
});

describe("sala", () => {
  it("o primeiro é o host; cabem 6; quem sai devolve a vaga e passa o host", () => {
    let s = lobby("ana", "bia");
    expect([s.hostId, canStart(s), canStart(lobby("ana"))]).toEqual(["ana", true, false]);
    for (let i = 2; i < MAX_PLAYERS; i++) s = ok(addBot(s, "easy"));
    expect(err(joinLobby(s, { id: "caio", name: "Caio" }))).toBe("room_full");
    expect(err(addBot(s, "easy"))).toBe("room_full");
    expect(removePlayer(s, "ana").hostId).toBe("bia");
    expect(removePlayer(removePlayer(s, "ana"), "bia").hostId).toBeNull();
  });
  it("bots têm nomes e ids diferentes, e o nível muda", () => {
    let s = ok(addBot(ok(addBot(lobby("ana"), "easy")), "hard"));
    expect(s.players.slice(1).every((p) => p.id.startsWith(BOT_PREFIX))).toBe(true);
    expect(new Set(s.players.map((p) => p.name)).size).toBe(3);
    s = ok(setBotLevel(s, `${BOT_PREFIX}1`, "hard"));
    expect(s.players[1].bot).toBe("hard");
    expect(err(setBotLevel(s, "ana", "hard"))).toBe("not_a_bot");
    expect(err(addBot(s, "impossível" as never))).toBe("bad_level");
  });
  it("baralho e tamanho só aceitam os da lista, e só antes de começar", () => {
    const s = ok(setPairs(ok(setDeck(lobby("ana", "bia"), "azulejos")), 18));
    expect([s.deck, s.pairs]).toEqual(["azulejos", 18]);
    expect(err(setDeck(s, "__proto__"))).toBe("bad_deck");
    expect(err(setPairs(s, 9))).toBe("bad_pairs");
    const on = ok(startGame(s, ctx()));
    expect([err(setDeck(on, "bichos")), err(setPairs(on, 8)), err(addBot(on, "easy")), err(joinLobby(on, { id: "caio", name: "Caio" }))]).toEqual(["not_in_lobby", "not_in_lobby", "not_in_lobby", "game_in_progress"]);
  });
});

describe("a mesa", () => {
  it("cada figura aparece exatamente duas vezes, em todos os tamanhos", () => {
    for (const pairs of PAIR_CHOICES) {
      const s = ok(startGame({ ...lobby("ana", "bia"), pairs }, ctx(500, pairs)));
      expect(s.board).toHaveLength(pairs * 2);
      const count = new Map<number, number>();
      for (const f of s.board) count.set(f, (count.get(f) ?? 0) + 1);
      expect([...count.values()].every((n) => n === 2)).toBe(true);
      expect(s.deadline).toBe(500 + TIMING.FLIP_MS);
      expect(s.taken.every((t) => t === null)).toBe(true);
    }
  });
  it("sozinho não começa", () => expect(err(startGame(lobby("ana"), ctx()))).toBe("not_enough_players"));
});

describe("virar cartas", () => {
  it("par: fica com quem achou, que joga de novo; a sequência conta", () => {
    let s = ok(flip(table(), "ana", 0, ctx()));
    expect([s.open, s.taken[0], canFlip(s, "ana")]).toEqual([[0], null, true]);
    s = ok(flip(s, "ana", 8, ctx()));
    expect(s.events).toEqual([{ t: "flip", p: "ana", at: 8 }, { t: "pair", p: "ana", face: 0, run: 1 }]);
    expect([s.taken[0], s.taken[8], canFlip(s, "ana")]).toEqual(["ana", "ana", false]);
    s = ok(settle(s, 0));
    expect([turnOf(s), s.open]).toEqual(["ana", []]);
    s = play(s, "ana", 1, 9);
    expect(s.players[0]).toMatchObject({ pairs: 2, run: 2, best: 2, misses: 0 });
  });
  it("erro: as cartas voltam, a vez passa e a sequência zera", () => {
    let s = play(table(), "ana", 0, 8);
    s = ok(flip(ok(flip(s, "ana", 1, ctx())), "ana", 2, ctx()));
    expect(s.events[1]).toEqual({ t: "miss", p: "ana" });
    expect(turnOf(s)).toBe("ana"); // the table is still looking
    s = ok(settle(s, 77));
    expect([turnOf(s), s.open, s.taken[1], s.deadline]).toEqual(["bia", [], null, 77 + TIMING.FLIP_MS]);
    expect(s.players[0]).toMatchObject({ pairs: 1, run: 0, best: 1, misses: 1 });
  });
  it("recusa fora da vez, terceira carta, carta já virada, já levada e lixo", () => {
    let s = ok(flip(table(), "ana", 0, ctx()));
    expect(err(flip(s, "bia", 1, ctx()))).toBe("not_your_turn");
    expect(err(flip(s, "ninguém", 1, ctx()))).toBe("not_your_turn");
    expect(err(flip(s, "ana", 0, ctx()))).toBe("bad_card");
    for (const at of [-1, 16, 1.5, Number.NaN, "3" as never, null as never]) expect(err(flip(s, "ana", at, ctx()))).toBe("bad_card");
    s = ok(flip(s, "ana", 8, ctx()));
    expect(err(flip(s, "ana", 3, ctx()))).toBe("wait");
    s = ok(settle(s, 0));
    expect(err(flip(s, "ana", 8, ctx()))).toBe("bad_card");
    expect(err(settle(s, 0))).toBe("not_now");
    expect(err(flip(lobby("ana", "bia"), "ana", 0, ctx()))).toBe("not_playing");
  });
  it("tempo esgotado: a carta volta e a vez passa, sem contar erro", () => {
    let s = ok(flip(play(table("ana", "bia", "caio"), "ana", 0, 8), "ana", 1, ctx()));
    s = ok(passTurn(s, 9000));
    expect([turnOf(s), s.open, s.players[0].misses, s.players[0].run, s.deadline]).toEqual(["bia", [], 0, 0, 9000 + TIMING.FLIP_MS]);
    expect(s.events).toEqual([{ t: "pass", p: "ana" }]);
    // With two cards up it is not the time to pass.
    expect(err(passTurn(ok(flip(ok(flip(s, "bia", 1, ctx())), "bia", 2, ctx())), 0))).toBe("not_now");
  });
});

describe("fim", () => {
  it("acaba quando não sobra par, só depois de mostrar o último", () => {
    let s = table();
    for (let i = 0; i < 7; i++) s = play(s, "ana", i, i + 8);
    s = ok(flip(ok(flip(s, "ana", 7, ctx())), "ana", 15, ctx()));
    expect(s.phase).toBe("playing");
    s = ok(settle(s, 0));
    expect([s.phase, s.winnerId, s.standings!.map((x) => [x.playerId, x.pairs, x.best])]).toEqual(["game_over", "ana", [["ana", 8, 8], ["bia", 0, 0]]]);
    expect(err(flip(s, "ana", 0, ctx()))).toBe("not_playing");
  });
  it("empate: maior sequência; depois, quem errou menos", () => {
    // Ana takes 4 in two runs of 2 and misses twice; Bia takes 4 in a row.
    let s = play(play(table(), "ana", 0, 8), "ana", 1, 9);
    s = play(play(s, "ana", 2, 3), "bia", 2, 3);
    s = play(play(play(s, "ana", 2, 10), "ana", 3, 11), "ana", 4, 5);
    for (const i of [4, 5, 6, 7]) s = play(s, "bia", i, i + 8);
    expect(s.standings!.map((x) => [x.playerId, x.pairs, x.best])).toEqual([["bia", 4, 4], ["ana", 4, 2]]);

    const tie = { ...table(), players: table().players.map((p) => ({ ...p, pairs: 4, best: p.id === "ana" ? 1 : 2, misses: p.id === "ana" ? 3 : 5 })) };
    const last = { ...tie, taken: tie.taken.map((_, i) => (i % 8 === 7 ? null : "bia")) };
    const done = play({ ...last, players: last.players.map((p) => (p.id === "ana" ? { ...p, pairs: 3, best: 2 } : p)) }, "ana", 7, 15);
    expect(done.standings!.map((x) => [x.playerId, x.misses])).toEqual([["ana", 3], ["bia", 5]]);
  });
  it("de volta à sala: fica quem está aqui, com baralho e tamanho, e a contagem zera", () => {
    let s: MemoriaState = { ...table("ana", "bia", "caio"), deck: "comidas" };
    for (let i = 0; i < 8; i++) s = play(s, "ana", i, i + 8);
    const back = returnToLobby(setPlayerConnected(s, "ana", false));
    expect(back).toMatchObject({ phase: "lobby", deck: "comidas", pairs: 8, hostId: "bia", gameNumber: 1, board: [], standings: null });
    expect(back.players.map((p) => [p.id, p.pairs])).toEqual([["bia", 0], ["caio", 0]]);
  });
  it("sair no meio só desconecta, e o relógio renova quando a sala acorda", () => {
    const s = table();
    const gone = removePlayer(s, "ana");
    expect(gone.players.map((p) => [p.id, p.connected])).toEqual([["ana", false], ["bia", true]]);
    expect(setPlayerConnected(gone, "ana", false)).toBe(gone);
    expect(refreshClock(s, 5000).deadline).toBe(5000 + TIMING.FLIP_MS);
    const l = lobby("ana");
    expect(refreshClock(l, 5000)).toBe(l);
  });
});

describe("o que cada um vê", () => {
  it("só a figura do que está virado ou já foi levado; a memória dos bots não sai", () => {
    let s = ok(flip(play({ ...table(), memory: { "bot:1": [3, 4] } }, "ana", 0, 8), "ana", 5, ctx()));
    const v = toView(s, "bia");
    expect(v.faces.flatMap((f, i) => (f === null ? [] : [i]))).toEqual([0, 5, 8]);
    expect(v).not.toHaveProperty("board");
    expect(v).not.toHaveProperty("memory");
    expect([v.canFlip, toView(s, "ana").canFlip, toView(s, null).canFlip]).toEqual([false, true, false]);
    s = ok(flip(s, "ana", 6, ctx()));
    expect(toView(s, "ana").faces[6]).toBe(6);
    expect(toView(ok(settle(s, 0)), "ana").faces[6]).toBeNull();
  });
});

describe("bots", () => {
  const withMemory = (known: number[], open: number[] = []): MemoriaState => ({ ...table("ana", "bia"), memory: { bia: known }, open });

  it("acham o par que já viram, na primeira e na segunda carta", () => {
    for (let seed = 0; seed < 20; seed++) {
      expect([2, 10]).toContain(chooseFlip(withMemory([2, 5, 10]), "bia", mulberry32(seed)));
      expect(chooseFlip(withMemory([2, 5, 10], [2]), "bia", mulberry32(seed))).toBe(10);
    }
  });
  it("sem ter visto, chutam uma carta nova: trocar as figuras que ninguém viu não muda a escolha", () => {
    for (let seed = 0; seed < 200; seed++) {
      for (const open of [[], [0]]) {
        const s = withMemory([1, 2], open);
        const at = chooseFlip(s, "bia", mulberry32(seed));
        expect([1, 2, ...open]).not.toContain(at);
        // The same table with every unseen card shuffled: a bot that peeked would choose differently.
        const seen = new Set([1, 2, ...open]);
        const unseen = s.board.flatMap((f, i) => (seen.has(i) ? [] : [f]));
        const other = { ...s, board: s.board.map((f, i) => (seen.has(i) ? f : unseen.pop()!)) };
        expect(other.board).not.toEqual(s.board);
        expect(chooseFlip(other, "bia", mulberry32(seed))).toBe(at);
      }
    }
  });
  it("nunca escolhem carta levada ou virada, mesmo lembrando de tudo", () => {
    let s: MemoriaState = { ...table(), memory: { bia: Array.from({ length: 16 }, (_, i) => i) } };
    s = play(s, "ana", 0, 8);
    for (let seed = 0; seed < 50; seed++) {
      expect([0, 8]).not.toContain(chooseFlip(s, "bia", mulberry32(seed)));
      expect(chooseFlip({ ...s, open: [3] }, "bia", mulberry32(seed))).toBe(11);
    }
  });
  it("só guardam o que foi mostrado, e o difícil guarda mais que o fácil", () => {
    const kept = (level: "easy" | "medium" | "hard") => {
      let n = 0;
      for (let seed = 1; seed <= 300; seed++) {
        const s = ok(startGame({ ...ok(addBot(lobby("ana"), level)), pairs: 8 }, ctx(0, seed)));
        const after = ok(flip({ ...s, turn: 0 }, "ana", 5, ctx(0, seed + 1000)));
        const memory = after.memory[`${BOT_PREFIX}1`] ?? [];
        expect(memory.every((i) => i === 5)).toBe(true);
        n += memory.length;
      }
      return n / 300;
    };
    const [easy, medium, hard] = [kept("easy"), kept("medium"), kept("hard")];
    expect(easy).toBeLessThan(medium);
    expect(medium).toBeLessThan(hard);
    expect(hard).toBeGreaterThan(0.8);
  });
});
