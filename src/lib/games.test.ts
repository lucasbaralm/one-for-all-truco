import { describe, expect, it } from "vitest";
import * as adedonha from "./adedonha/engine";
import * as botao from "./botao/engine";
import * as cara from "./cara/engine";
import * as conchavo from "./conchavo/engine";
import * as damas from "./damas/engine";
import * as dobble from "./dobble/engine";
import * as domino from "./domino/engine";
import * as forca from "./forca/engine";
import * as fodinha from "./game/lobby";
import { GAMES, GAME_IDS, gameOfParty, isGame, randomRoomCode, roomPath, seatsLabel, watchersIn } from "./games";
import * as ludo from "./ludo/engine";
import { HISTORY_PREFIX } from "./matchHistory";
import * as memoria from "./memoria/engine";
import * as mimica from "./mimica/engine";
import * as minas from "./minas/engine";
import * as minigolfe from "./minigolfe/engine";
import * as monopoly from "./monopoly/engine";
import * as rabisco from "./rabisco/engine";
import { mulberry32 } from "./random";
import * as sinuca from "./sinuca/engine";
import * as trivia from "./trivia/engine";
import * as uno from "./uno/engine";
import * as vinteum from "./vinteum/engine";

// The catalog repeats numbers that belong to the engines (the home page must not load all of them): this keeps both equal.

describe("catálogo de jogos", () => {
  it("as vagas são as do motor de cada jogo", () => {
    for (const [game, engine] of Object.entries({ adedonha, dobble, domino, forca, ludo, mimica, monopoly, banco: monopoly, uno, rabisco, conchavo, memoria, damas, minas, vinteum, botao, sinuca, minigolfe, trivia }) as [keyof typeof GAMES, { MIN_PLAYERS: number; MAX_PLAYERS: number }][]) {
      expect([game, GAMES[game].min, GAMES[game].max]).toEqual([game, engine.MIN_PLAYERS, engine.MAX_PLAYERS]);
    }
    expect([GAMES.cara.min, GAMES.cara.max]).toEqual([cara.PLAYERS, cara.PLAYERS]);
    expect([GAMES.fodinha.min, GAMES.fodinha.max]).toEqual([fodinha.MIN_PLAYERS, null]);
  });

  it("tem todos os jogos do histórico, com sala e página próprias", () => {
    expect([...GAME_IDS].sort()).toEqual(["fodinha", ...Object.keys(HISTORY_PREFIX)].sort());
    expect(new Set(GAME_IDS.map((g) => GAMES[g].party)).size).toBe(GAME_IDS.length);
    expect(new Set(GAME_IDS.map((g) => GAMES[g].route)).size).toBe(GAME_IDS.length);
    for (const g of GAME_IDS) expect(gameOfParty(GAMES[g].party)).toBe(g);
    expect(gameOfParty("xadrez")).toBeNull();
  });

  it("endereço da sala: a Fodinha mora em /game", () => {
    expect(roomPath("fodinha", "ABCD")).toBe("/game/ABCD");
    expect(roomPath("cara", "A/B")).toBe("/cara/A%2FB");
  });

  it("isGame só aceita jogos de verdade", () => {
    expect(isGame("uno")).toBe(true);
    for (const v of ["", "xadrez", "toString", "__proto__", null, 3, {}]) expect(isGame(v)).toBe(false);
  });

  it("textos de vagas e quem sobra", () => {
    expect(seatsLabel("ludo")).toBe("2 a 4 jogadores");
    expect(seatsLabel("cara")).toBe("2 jogadores");
    expect(seatsLabel("fodinha")).toBe("2 ou mais jogadores");
    expect(watchersIn("cara", 5)).toBe(3);
    expect(watchersIn("cara", 1)).toBe(0);
    expect(watchersIn("fodinha", 30)).toBe(0);
  });

  it("código de sala: letras maiúsculas do tamanho pedido", () => {
    expect(randomRoomCode(4, mulberry32(1))).toMatch(/^[A-Z]{4}$/);
    expect(randomRoomCode(6, () => 0.999999)).toBe("ZZZZZZ");
  });
});
