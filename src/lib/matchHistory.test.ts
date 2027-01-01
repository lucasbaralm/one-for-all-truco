import { describe, expect, it } from "vitest";
import { cardsLabel } from "./dobble/labels";
import { describeResult, gameOf, roomCodeOf } from "./matchHistory";

describe("histórico de partidas: de que jogo é cada linha", () => {
  it("o prefixo do room_id diz o jogo; sem prefixo é Fodinha", () => {
    expect(gameOf("LUDO:ABCD")).toBe("ludo");
    expect(gameOf("DOBBLE:XY12")).toBe("dobble");
    expect(gameOf("UNO:K3K3")).toBe("uno");
    expect(gameOf("FORCA:ZZ99")).toBe("forca");
    expect(gameOf("MIMICA:ZZ99")).toBe("mimica");
    expect(gameOf("MONOPOLY:K3K3")).toBe("monopoly");
    expect(gameOf("BANCO:K3K3")).toBe("banco");
    expect(gameOf("DOMINO:K3K3")).toBe("domino");
    expect(gameOf("ADEDONHA:K3K3")).toBe("adedonha");
    expect(gameOf("CARA:K3K3")).toBe("cara");
    for (const g of ["rabisco", "conchavo", "memoria", "damas", "minas", "vinteum", "botao", "sinuca", "minigolfe", "trivia"]) expect(gameOf(`${g.toUpperCase()}:K3K3`)).toBe(g);
    expect(gameOf("ABCD")).toBe("fodinha");
    // "LUDO" without the colon is not Ludo (a Fodinha room code can be LUDO)
    expect(gameOf("LUDO")).toBe("fodinha");
    expect(gameOf("BANCO")).toBe("fodinha");
  });

  it("mostra só o código da sala, sem o prefixo", () => {
    expect(roomCodeOf("LUDO:ABCD")).toBe("ABCD");
    expect(roomCodeOf("DOBBLE:ZZZZZZ")).toBe("ZZZZZZ");
    expect(roomCodeOf("UNO:ABCD")).toBe("ABCD");
    expect(roomCodeOf("FORCA:ABCD")).toBe("ABCD");
    expect(roomCodeOf("MIMICA:ABCD")).toBe("ABCD");
    expect(roomCodeOf("MONOPOLY:ABCD")).toBe("ABCD");
    expect(roomCodeOf("BANCO:ABCD")).toBe("ABCD");
    expect(roomCodeOf("DOMINO:ABCD")).toBe("ABCD");
    expect(roomCodeOf("ADEDONHA:ABCD")).toBe("ABCD");
    expect(roomCodeOf("CARA:ABCD")).toBe("ABCD");
    for (const g of ["RABISCO", "CONCHAVO", "MEMORIA", "DAMAS", "MINAS", "VINTEUM", "BOTAO", "SINUCA", "MINIGOLFE", "TRIVIA"]) expect(roomCodeOf(`${g}:ABCD`)).toBe("ABCD");
    expect(roomCodeOf("ABCD")).toBe("ABCD");
  });
});

describe("describeResult — cada jogo conta pontos do seu jeito", () => {
  it("Fodinha: placar (menos é melhor)", () => {
    expect(describeResult("fodinha", { name: "Ana", score: 7 })).toBe("Ana (7)");
  });

  it("Ludo: peças em casa de 4", () => {
    expect(describeResult("ludo", { name: "Bia", score: 3 })).toBe("Bia (3/4 em casa)");
  });

  it("Dobble Torre: cartas na pilha, com singular", () => {
    expect(describeResult("dobble", { name: "Cris", score: 30, mode: "tower" })).toBe("Cris (30 cartas)");
    expect(describeResult("dobble", { name: "Cris", score: 1, mode: "tower" })).toBe("Cris (1 carta)");
    expect(describeResult("dobble", { name: "Cris", score: 5 })).toBe("Cris (5 cartas)"); // no mode = Torre
  });

  it("Dobble Poço: 'acabou' pra quem esvaziou o monte, 'faltavam N' pros outros", () => {
    expect(describeResult("dobble", { name: "Dani", score: 0, mode: "well" })).toBe("Dani (acabou)");
    expect(describeResult("dobble", { name: "Edu", score: 12, mode: "well" })).toBe("Edu (faltavam 12)");
  });
});

describe("describeResult — Uno e Forca", () => {
  it("Uno: 'zerou a mão' pra quem ganhou, cartas que sobraram pros outros", () => {
    expect(describeResult("uno", { name: "Ana", score: 0 })).toBe("Ana (zerou a mão)");
    expect(describeResult("uno", { name: "Bia", score: 1 })).toBe("Bia (1 carta)");
    expect(describeResult("uno", { name: "Cris", score: 9 })).toBe("Cris (9 cartas)");
  });

  it("Cara a Cara: rodadas vencidas, com singular", () => {
    expect(describeResult("cara", { name: "Ana", score: 2 })).toBe("Ana (2 rodadas)");
    expect(describeResult("cara", { name: "Bia", score: 1 })).toBe("Bia (1 rodada)");
  });

  it("Forca: pontos", () => {
    expect(describeResult("forca", { name: "Dani", score: 120 })).toBe("Dani (120 pts)");
  });
});

describe("describeResult — Dominó e Adedonha", () => {
  it("Dominó: pontos da dupla, com singular", () => {
    expect(describeResult("domino", { name: "Ana", score: 6 })).toBe("Ana (6 pontos)");
    expect(describeResult("domino", { name: "Bia", score: 1 })).toBe("Bia (1 ponto)");
  });

  it("Adedonha: pontos", () => {
    expect(describeResult("adedonha", { name: "Cris", score: 85 })).toBe("Cris (85 pts)");
  });
});

describe("describeResult — Monopoly e Banco Imobiliário", () => {
  it("o patrimônio no fim, na moeda de cada jogo", () => {
    expect(describeResult("monopoly", { name: "Ana", score: 2350 })).toBe("Ana (patrimônio $2.350)");
    expect(describeResult("monopoly", { name: "Bia", score: 0 })).toBe("Bia (patrimônio $0)");
    expect(describeResult("banco", { name: "Cris", score: 12500 })).toBe("Cris (patrimônio R$ 12.500)");
  });
});

describe("describeResult: os dez mais novos", () => {
  const of = (game: Parameters<typeof describeResult>[0], score: number) => describeResult(game, { name: "Ana", score });
  it("cada um na sua medida, com singular", () => {
    expect(of("rabisco", 42)).toBe("Ana (42 pts)");
    expect(of("conchavo", 1)).toBe("Ana (1º lugar)");
    expect([of("memoria", 1), of("memoria", 7)]).toEqual(["Ana (1 par)", "Ana (7 pares)"]);
    expect([of("damas", 1), of("damas", 0)]).toEqual(["Ana (1 peça)", "Ana (0 peças)"]);
    expect(of("minas", 87)).toBe("Ana (87% do campo)");
    expect([of("vinteum", 1), of("vinteum", 130)]).toEqual(["Ana (1 ficha)", "Ana (130 fichas)"]);
    expect([of("sinuca", 1), of("sinuca", 7)]).toEqual(["Ana (1 bola)", "Ana (7 bolas)"]);
    expect([of("minigolfe", 1), of("minigolfe", 23)]).toEqual(["Ana (1 tacada)", "Ana (23 tacadas)"]);
    expect(of("trivia", 900)).toBe("Ana (900 pts)");
    expect([of("botao", 1), of("botao", 3)]).toEqual(["Ana (1 gol)", "Ana (3 gols)"]);
  });
});

describe("cardsLabel (Dobble)", () => {
  it("Torre: '1 carta', 'N cartas'", () => {
    expect(cardsLabel(1, "tower")).toBe("1 carta");
    expect(cardsLabel(0, "tower")).toBe("0 cartas");
    expect(cardsLabel(12, "tower")).toBe("12 cartas");
  });

  it("Poço: 'falta 1', 'faltam N'", () => {
    expect(cardsLabel(1, "well")).toBe("falta 1");
    expect(cardsLabel(0, "well")).toBe("faltam 0");
    expect(cardsLabel(27, "well")).toBe("faltam 27");
  });
});
