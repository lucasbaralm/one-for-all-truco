import { describe, expect, it } from "vitest";
import type { Standing } from "./engine";
import { adedonhaHeadline, myChips, resultLabel, standingLine } from "./summary";

const st = (p: Partial<Standing> = {}): Standing => ({ playerId: "a", name: "Ana", score: 0, rank: 1, tens: 0, fives: 0, annulled: 0, stops: 0, ...p });

describe("resultLabel e standingLine", () => {
  it("pontos, únicas sempre; o resto só quando tem", () => {
    expect(resultLabel(st({ score: 85 }))).toBe("85 pts");
    expect(standingLine(st())).toBe("0 únicas");
    expect(standingLine(st({ tens: 1 }))).toBe("1 única");
    expect(standingLine(st({ tens: 6, fives: 2, annulled: 1, stops: 2 }))).toBe("6 únicas · 2 repetidas · 1 anulada · 2 STOPs");
  });

  it("empate aparece na linha", () => {
    const all = [st({ playerId: "a", score: 70 }), st({ playerId: "b", name: "Bia", score: 70 }), st({ playerId: "c", name: "Caio", score: 40, rank: 3 })];
    expect(standingLine(all[1], all)).toBe("empate em 1º · 0 únicas");
    expect(standingLine(all[2], all)).toBe("0 únicas");
  });

  it("aguenta estatística faltando", () => {
    expect(standingLine({ playerId: "a", name: "A", score: 10, rank: 1 } as Standing)).toBe("0 únicas");
  });
});

describe("myChips", () => {
  it("fichinhas do meu desempenho, só com o que aconteceu", () => {
    expect(myChips(undefined)).toEqual([]);
    expect(myChips(st({ score: 50, tens: 5 }))).toEqual(["⭐ 50 pontos", "🥇 5 respostas únicas (10)"]);
    expect(myChips(st({ score: 65, tens: 5, fives: 3, annulled: 1, stops: 1 }))).toEqual([
      "⭐ 65 pontos",
      "🥇 5 respostas únicas (10)",
      "🤝 3 repetidas (5)",
      "🚫 1 anulada",
      "🛑 1 STOP gritado",
    ]);
  });
});

describe("adedonhaHeadline", () => {
  const solo = [st({ playerId: "a", name: "Ana", score: 90 }), st({ playerId: "b", name: "Bia", score: 60, rank: 2 }), st({ playerId: "c", name: "Caio", score: 60, rank: 2 })];
  const tied = [st({ playerId: "a", name: "Ana", score: 90 }), st({ playerId: "b", name: "Bia", score: 90 }), st({ playerId: "c", name: "Caio", score: 60, rank: 3 })];

  it("vencedor sozinho, outro lugar (com empate) e quem assistia", () => {
    expect(adedonhaHeadline(solo, "a")).toEqual({ tone: "win", kicker: "Parabéns!", title: "Você venceu!" });
    expect(adedonhaHeadline(solo, "b")).toEqual({ tone: "lose", kicker: "Fim de jogo", title: "Você ficou em 2º lugar (empate)", subtitle: "Ana venceu" });
    expect(adedonhaHeadline(solo, null)).toEqual({ tone: "spectator", kicker: "Fim de jogo", title: "Ana venceu" });
  });

  it("empate no topo: quem empatou divide o 1º lugar", () => {
    expect(adedonhaHeadline(tied, "b")).toEqual({ tone: "win", kicker: "Empate!", title: "Você dividiu o 1º lugar", subtitle: "junto com Ana" });
    expect(adedonhaHeadline(tied, "c")).toEqual({ tone: "lose", kicker: "Fim de jogo", title: "Você ficou em 3º lugar", subtitle: "Empate no 1º lugar: Ana e Bia" });
    expect(adedonhaHeadline(tied, "x").title).toBe("Empate no 1º lugar: Ana e Bia");
  });
});
