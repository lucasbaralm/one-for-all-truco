import { describe, expect, it } from "vitest";
import { titleKey } from "@/lib/mimica/titles";
import { IDS_BY_LEVEL, WORDS, judgeGuess, letterSlots, wordPattern, wordShape } from "./catalog";
import { MAX_GUESS_CHARS } from "./engine";

const word = (text: string) => WORDS.find((w) => w.text === text)!;

describe("as palavras", () => {
  it("são muitas em cada nível, sem repetir nenhum nome, e todas cabem num chute", () => {
    for (const ids of Object.values(IDS_BY_LEVEL)) expect(ids.length).toBeGreaterThan(80);
    const names = WORDS.flatMap((w) => w.names.map(titleKey));
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
    expect(names.every((n) => n.length > 0)).toBe(true);
    expect(WORDS.filter((w) => w.text.length > MAX_GUESS_CHARS || /[—–]/.test(w.text))).toEqual([]);
  });
  it("cada palavra aceita a si mesma e aos sinônimos, e nenhuma aceita outra do catálogo", () => {
    for (const w of WORDS) for (const n of w.names) expect([n, judgeGuess(n, w)]).toEqual([n, "right"]);
    for (const w of WORDS) for (const o of WORDS) if (o !== w) expect([o.text, w.text, judgeGuess(o.text, w) === "right"]).toEqual([o.text, w.text, false]);
  });
});

describe("o chute", () => {
  it("não liga pra acento, maiúscula, espaço nem hífen", () => {
    for (const g of ["ARVORE", " árvore ", "Árvore!"]) expect(judgeGuess(g, word("árvore"))).toBe("right");
    expect(judgeGuess("guarda chuva", word("guarda-chuva"))).toBe("right");
    expect(judgeGuess("sombrinha", word("guarda-chuva"))).toBe("right");
  });
  it("perdoa um errinho em palavra comprida, mas não troca uma palavra por outra", () => {
    expect(judgeGuess("helicopitero", word("helicóptero"))).toBe("right");
    expect(judgeGuess("caneca", word("caneta"))).not.toBe("right");
  });
  it("avisa quando está perto e não quando está longe", () => {
    expect(judgeGuess("caneca", word("caneta"))).toBe("close");
    expect(judgeGuess("banana", word("caneta"))).toBe("wrong");
    expect(judgeGuess("  ", word("caneta"))).toBe("wrong");
  });
});

describe("os quadradinhos", () => {
  it("escondem as letras e mostram espaço e hífen", () => {
    expect(wordPattern("pé-de meia", [])).toEqual([null, null, "-", null, null, " ", null, null, null, null]);
    expect(wordPattern("sol", [1])).toEqual([null, "o", null]);
    expect(wordPattern("sol", [], true).join("")).toBe("sol");
    expect(letterSlots("arco-íris")).toEqual([0, 1, 2, 3, 5, 6, 7, 8]);
    expect(wordShape("dar nó em pingo d'água")).toEqual({ words: 5, letters: 17 });
  });
});
