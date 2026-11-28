import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CATALOG } from "@/lib/adedonha/categories";
import { toView } from "@/lib/adedonha/engine";
import { ids, reviewing } from "@/lib/adedonha/testKit";
import { ReviewCard } from "./ReviewCard";

const animal = CATALOG.find((c) => c.id === "animal")!;

function card(viewer: string, opts: { interactive?: boolean; players?: number; flags?: Record<string, Record<string, string[]>> } = {}) {
  const players = ids(opts.players ?? 4);
  const answers: Record<string, Record<string, string>> = { a: { animal: "Macaco" }, b: { animal: "macaco!" }, c: { animal: "Gato" } };
  const s = reviewing({ players, letter: "M", answers, flags: opts.flags ?? { a: { animal: ["b"] } } });
  const v = toView(s, viewer);
  const cells = Object.fromEntries(v.players.map((p) => [p.id, v.board![p.id].animal]));
  return renderToStaticMarkup(
    <ReviewCard category={animal} letter="M" players={v.players} cells={cells} me={viewer} seated={players.includes(viewer)} interactive={opts.interactive ?? true} colorOf={() => "#fff"} onFlag={() => {}} />
  );
}

const points = (html: string) => [...html.matchAll(/data-adedonha-answer="([^"]+)" data-points="(\d+)"/g)].map((m) => [m[1], Number(m[2])]);
const flagButtons = (html: string) => [...html.matchAll(/data-adedonha-flag="([^"]+)"/g)].map((m) => m[1]);

describe("ReviewCard", () => {
  it("uma linha por pessoa com o selo 10/5/0 e o motivo", () => {
    const html = card("d");
    expect(html).toContain('data-adedonha-card="animal"');
    expect(points(html)).toEqual([
      ["a:animal", 5],
      ["b:animal", 5],
      ["c:animal", 0],
      ["d:animal", 0],
    ]);
    expect(html).toContain("repetida");
    expect(html).toContain("não começa com M");
    expect(html).toContain("(vazio)");
    expect(html).toContain("em branco");
  });

  it("'não vale' só nas respostas dos outros que valem por si só, com a contagem e o que eu marquei", () => {
    const html = card("b");
    // b can flag a (valid answer); not their own, not c (wrong letter), not d (empty)
    expect(flagButtons(html)).toEqual(["a:animal"]);
    expect(html).toMatch(/data-adedonha-flag="a:animal" data-count="1" aria-pressed="true"/);
    const other = card("c");
    expect(flagButtons(other)).toEqual(["a:animal", "b:animal"]);
    expect(other).toMatch(/data-adedonha-flag="a:animal" data-count="1" aria-pressed="false"/);
  });

  it("anulada pela maioria aparece riscada com 0", () => {
    const html = card("d", { flags: { a: { animal: ["b", "c", "d"] } } });
    expect(points(html)[0]).toEqual(["a:animal", 0]);
    expect(html).toContain('data-annulled="true"');
    expect(html).toContain("anulada");
    // with a's answer annulled, b's is unique again
    expect(points(html)[1]).toEqual(["b:animal", 10]);
  });

  it("no resultado (e pra quem assiste) não tem botão, só a contagem", () => {
    expect(flagButtons(card("b", { interactive: false }))).toEqual([]);
    const spectator = card("zeca");
    expect(flagButtons(spectator)).toEqual([]);
    expect(spectator).toContain('aria-label="1 marcaram não vale"');
  });

  it("aguenta 10 pessoas", () => {
    const html = card("a", { players: 10 });
    expect(points(html)).toHaveLength(10);
    expect(flagButtons(html)).toEqual(["b:animal"]);
  });
});
