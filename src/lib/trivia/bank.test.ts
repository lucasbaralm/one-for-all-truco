import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BANK } from "./bank";
import { THEME, THEMES } from "./config";

const ALL = THEMES.flatMap((t) => BANK[t]);
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

describe("banco de perguntas", () => {
  it("tem mais de 400, equilibradas entre os temas e com as três dificuldades em cada um", () => {
    expect(ALL.length).toBeGreaterThanOrEqual(400);
    for (const t of THEMES) {
      expect(THEME[t].label.length).toBeGreaterThan(0);
      expect(BANK[t].length, t).toBeGreaterThanOrEqual(50);
      for (const d of [1, 2, 3]) expect(BANK[t].filter((q) => q.difficulty === d).length, `${t} dificuldade ${d}`).toBeGreaterThanOrEqual(5);
    }
  });

  it("nenhuma pergunta nem código se repete", () => {
    expect(new Set(ALL.map((q) => q.id)).size).toBe(ALL.length);
    expect(new Set(ALL.map((q) => plain(q.text))).size).toBe(ALL.length);
  });

  it.each(THEMES)("%s: quatro opções diferentes, textos que cabem na tela, sem travessão nem resposta entregue", (t) => {
    for (const q of BANK[t]) {
      const options = [q.right, ...q.wrong];
      expect(new Set(options.map(plain)).size, q.text).toBe(4);
      expect(q.text, q.text).toMatch(/\?$/);
      expect(q.text.length, q.text).toBeLessThanOrEqual(90);
      for (const o of options) {
        expect(o.trim().length, `${q.text} / ${o}`).toBeGreaterThan(0);
        expect(o.length, `${q.text} / ${o}`).toBeLessThanOrEqual(36);
      }
      expect([q.text, ...options].join(" "), q.text).not.toMatch(/[\u2013\u2014]| {2}/);
      // a whole answer inside its own question gives it away
      if (plain(q.right).length > 3) expect(` ${plain(q.text)} `, q.text).not.toContain(` ${plain(q.right)} `);
    }
  });

  it("nada que muda com o tempo", () => {
    for (const q of ALL) expect(q.text, q.text).not.toMatch(/\batua(l|is|lmente)\b|\bhoje em dia\b|recorde|recordista|população/i);
  });
});

// ── The answers never go into the site's JavaScript ────────────────────────

const SRC = resolve(__dirname, "../..");
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
const find = (from: string, spec: string): string | null => {
  const base = spec.startsWith("@/") ? join(SRC, spec.slice(2)) : spec.startsWith(".") ? resolve(from, "..", spec) : null;
  if (!base) return null;
  return [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")].find((p) => /\.tsx?$/.test(p) && statSync(p, { throwIfNoEntry: false })?.isFile()) ?? null;
};
/** What a file really loads (type-only imports disappear when compiled). */
const loads = (file: string): string[] =>
  [...readFileSync(file, "utf8").matchAll(/(?:^|\n)\s*(?:import|export)\s+(?!type\b)([^;]*?from\s+)?["']([^"']+)["']/g)]
    .filter(([, names]) => {
      const list = /\{([^}]*)\}/.exec(names ?? "");
      const outside = (names ?? "").replace(/\{[^}]*\}/, "").replace(/from\s*$/, "").replace(/[,\s]/g, "");
      return !list || outside !== "" || list[1].split(",").some((n) => n.trim() !== "" && !n.trim().startsWith("type "));
    })
    .map(([, , spec]) => find(file, spec))
    .filter((f): f is string => f !== null);

describe("as respostas não vão pro navegador", () => {
  it("nenhuma tela carrega o banco de perguntas, nem por tabela", () => {
    const start = [...files(join(SRC, "components")), ...files(join(SRC, "app"))].filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
    const seen = new Map<string, string>();
    const queue = start.map((f) => [f, f] as const);
    while (queue.length > 0) {
      const [f, from] = queue.pop()!;
      if (seen.has(f)) continue;
      seen.set(f, from);
      for (const next of loads(f)) queue.push([next, f]);
    }
    const secret = [...seen].filter(([f]) => /trivia[\\/](bank|engine|controller)\.ts$|trivia[\\/]questions[\\/]/.test(f));
    expect(secret).toEqual([]);
    // the search really follows the imports
    expect([...seen.keys()].some((f) => /lib[\\/]games\.ts$/.test(f))).toBe(true);
    expect(loads(join(SRC, "lib/trivia/engine.ts")).some((f) => /bank\.ts$/.test(f))).toBe(true);
  });
});
