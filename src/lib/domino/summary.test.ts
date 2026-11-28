import { describe, expect, it } from "vitest";
import type { Standing } from "./engine";
import { dominoHeadline, myChips, resultLabel, standingLine } from "./summary";

const s: Standing = { playerId: "a", name: "Ana", side: 0, sidePoints: 6, played: 14, drawn: 4, passes: 3, points: 5, simple: 1, carroca: 1, laelo: 1, cruzada: 0 };

describe("resultLabel / standingLine / myChips", () => {
  it("os pontos do lado (a dupla com 4 jogadores)", () => {
    expect(resultLabel(s)).toBe("6 pontos");
    expect(resultLabel({ ...s, sidePoints: 1 })).toBe("1 ponto");
  });

  it("batidas por tipo, passes e compras", () => {
    expect(standingLine(s)).toBe("bateu 3 vezes (1 carroça, 1 lá-e-lô) · jogou 14 · passou 3 · comprou 4");
    expect(standingLine({ ...s, simple: 0, carroca: 0, laelo: 0, passes: 0, drawn: 0 })).toBe("não bateu · jogou 14");
    expect(standingLine({ ...s, simple: 0, carroca: 0, laelo: 0, cruzada: 1 })).toBe("bateu 1 vez (1 cruzada) · jogou 14 · passou 3 · comprou 4");
  });

  it("fichinhas do próprio desempenho; quem assistia não tem", () => {
    expect(myChips(s)).toEqual(["⭐ 5 pontos seus", "🏁 3 batidas", "🎯 1 carroça", "🎯 1 lá-e-lô", "✋ 3 passes", "📥 4 pedras compradas"]);
    expect(myChips({ ...s, points: 1, simple: 1, carroca: 0, laelo: 0, passes: 1, drawn: 1 })).toEqual(["⭐ 1 ponto seu", "🏁 1 batida", "✋ 1 passe", "📥 1 pedra comprada"]);
    expect(myChips(undefined)).toEqual([]);
  });

  it("partida salva antes das estatísticas não mostra 'undefined'", () => {
    const old = { playerId: "a", name: "Ana", side: 0, sidePoints: 3 } as unknown as Standing;
    expect(standingLine(old)).toBe("não bateu · jogou 0");
  });
});

describe("dominoHeadline", () => {
  const four = [
    { id: "a", name: "Ana" },
    { id: "b", name: "Beto" },
    { id: "c", name: "Cris" },
    { id: "d", name: "Duda" },
  ];
  const st = (id: string, side: number, pts: number): Standing => ({ ...s, playerId: id, name: id, side, sidePoints: pts });

  it("com 4: a dupla vence junto (o parceiro também vê 'Vocês venceram!')", () => {
    const standings = [st("a", 0, 6), st("c", 0, 6), st("b", 1, 2), st("d", 1, 2)];
    expect(dominoHeadline(four, standings, 0, "c")).toMatchObject({ tone: "win", title: "Vocês venceram!", subtitle: "Dupla: Você e Ana" });
    expect(dominoHeadline(four, standings, 0, "b")).toMatchObject({ tone: "lose", title: "Vocês perderam", subtitle: "Ana e Cris venceram" });
    expect(dominoHeadline(four, standings, 0, null)).toMatchObject({ tone: "spectator", title: "Ana e Cris venceram" });
  });

  it("com 2 ou 3: o de sempre (venceu / ficou em Nº lugar)", () => {
    const three = four.slice(0, 3);
    const standings = [st("b", 1, 6), st("a", 0, 3), st("c", 2, 1)];
    expect(dominoHeadline(three, standings, 1, "b")).toMatchObject({ tone: "win", title: "Você venceu!" });
    expect(dominoHeadline(three, standings, 1, "c")).toMatchObject({ tone: "lose", title: "Você ficou em 3º lugar" });
  });
});
