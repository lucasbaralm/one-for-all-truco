import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { toView } from "@/lib/domino/engine";
import { T, game, line, must } from "@/lib/domino/testKit";
import { playTile } from "@/lib/domino/engine";
import { DominoChain } from "./DominoChain";
import { ResultBanner, seatPositions } from "./DominoGame";
import { DominoHand } from "./DominoHand";
import { DominoTileView } from "./DominoTile";

// Dominoes screens rendered on the server (no browser): which tiles are clickable, how many
// pips each half has, where the line goes and when the ends become buttons.

const pips = (html: string) => (html.match(/data-pip=""/g) ?? []).length;
/** Disabled attribute as React renders it (not the Tailwind "disabled:" classes). */
const isDisabled = (button: string) => /\sdisabled=""/.test(button);
const buttons = (html: string) => html.match(/<button[^>]*>/g) ?? [];

describe("DominoTileView", () => {
  it("cada metade tem os pontos do seu número, deitada ou em pé", () => {
    for (const [a, b] of [
      [0, 0],
      [1, 6],
      [3, 5],
      [6, 6],
      [2, 4],
    ]) {
      expect(pips(renderToStaticMarkup(<DominoTileView a={a} b={b} />))).toBe(a + b);
      expect(pips(renderToStaticMarkup(<DominoTileView a={a} b={b} vertical />))).toBe(a + b);
    }
    const html = renderToStaticMarkup(<DominoTileView a={5} b={2} vertical />);
    expect(html).toContain('viewBox="0 0 100 200"');
    expect(html).toContain('data-domino-face="2-5"');
    expect(html).toContain('aria-label="Pedra 5 e 2"');
    expect(renderToStaticMarkup(<DominoTileView a={5} b={2} />)).toContain('viewBox="0 0 200 100"');
  });

  it("virada pra baixo não mostra pontos nem números", () => {
    const html = renderToStaticMarkup(<DominoTileView a={6} b={6} back vertical />);
    expect(pips(html)).toBe(0);
    expect(html).toContain('data-domino-face="back"');
    expect(html).toContain('aria-label="Pedra virada"');
    expect(html).not.toContain("Pedra 6");
  });
});

describe("DominoHand", () => {
  const hand = [T(3, 5), T(0, 0), T(6, 2)];

  it("na minha vez: as que encaixam ficam clicáveis (data-legal), as outras desabilitadas", () => {
    const html = renderToStaticMarkup(<DominoHand hand={hand} legal={new Set([T(3, 5), T(6, 2)])} myTurn selected={null} />);
    expect(html).toContain("data-domino-hand");
    const bs = buttons(html);
    expect(bs).toHaveLength(3);
    const byKey = (k: string) => bs.find((b) => b.includes(`data-domino-tile="${k}"`))!;
    expect(byKey("3-5")).toContain('data-legal="true"');
    expect(isDisabled(byKey("3-5"))).toBe(false);
    expect(byKey("0-0")).toContain('data-legal="false"');
    expect(isDisabled(byKey("0-0"))).toBe(true);
    expect(byKey("2-6")).toContain('data-legal="true"');
    expect(byKey("2-6")).toContain('aria-label="Jogar 2|6"');
    expect(html).toContain('aria-label="Jogar carroça de branco"');
  });

  it("fora da vez nada é clicável; a escolhida fica marcada", () => {
    const off = renderToStaticMarkup(<DominoHand hand={hand} legal={new Set([T(3, 5)])} myTurn={false} selected={null} />);
    expect(buttons(off).every(isDisabled)).toBe(true);
    expect(off).not.toContain('data-legal="true"');
    const picked = renderToStaticMarkup(<DominoHand hand={hand} legal={new Set([T(3, 5)])} myTurn selected={T(3, 5)} />);
    expect(buttons(picked).find((b) => b.includes('data-domino-tile="3-5"'))).toContain('data-selected="true"');
  });
});

describe("DominoChain", () => {
  const chain = line([
    [2, 6],
    [6, 6],
    [6, 3],
  ]);

  it("uma pedra por posição, em porcentagens dentro da mesa; a primeira marcada", () => {
    const html = renderToStaticMarkup(<DominoChain chain={chain} start={1} aspect={2} />);
    expect(html).toContain('data-domino-chain=""');
    expect(html).toContain('data-tiles="3"');
    const tiles = [...html.matchAll(/data-chain-tile="([^"]+)"[^>]*style="left:([\d.]+)%;top:([\d.]+)%;width:([\d.]+)%;height:([\d.]+)%/g)];
    expect(tiles.map((m) => m[1])).toEqual(["2-6", "6-6", "3-6"]);
    for (const m of tiles) {
      const [l, t, w, h] = m.slice(2).map(Number);
      expect(l).toBeGreaterThanOrEqual(0);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(l + w).toBeLessThanOrEqual(100.001);
      expect(t + h).toBeLessThanOrEqual(100.001);
    }
    expect(html.match(/data-first="true"/g)).toHaveLength(1);
    // the double in the middle goes across (standing), the others lie down
    expect(pips(html)).toBe(8 + 12 + 9);
    expect(html.match(/viewBox="0 0 100 200"/g)).toHaveLength(1);
  });

  it("as pontas viram botões só enquanto se escolhe, e só as que servem", () => {
    expect(renderToStaticMarkup(<DominoChain chain={chain} start={1} aspect={2} />)).not.toContain("data-domino-end");
    const both = renderToStaticMarkup(<DominoChain chain={chain} start={1} aspect={2} choosing={{ left: true, right: true }} />);
    expect(both).toContain('data-domino-end="left"');
    expect(both).toContain('data-domino-end="right"');
    expect(both).toContain('data-end-number="2"');
    expect(both).toContain('data-end-number="3"');
    expect(both).toContain('aria-label="Jogar na ponta esquerda (2)"');
    const one = renderToStaticMarkup(<DominoChain chain={chain} start={1} aspect={2} choosing={{ left: false, right: true }} />);
    expect(one).not.toContain('data-domino-end="left"');
  });

  it("mesa vazia: só a caixa", () => {
    const html = renderToStaticMarkup(<DominoChain chain={[]} start={0} aspect={1} />);
    expect(html).toContain('data-tiles="0"');
    expect(html).not.toContain("data-chain-tile");
  });
});

describe("lugares e fim de mão", () => {
  it("o próximo senta à direita, o parceiro na frente", () => {
    expect(seatPositions(4, 0)).toEqual([
      { seat: 3, position: "left" },
      { seat: 2, position: "across" },
      { seat: 1, position: "right" },
    ]);
    expect(seatPositions(4, 2).find((s) => s.position === "across")!.seat).toBe(0);
    expect(seatPositions(3, 1)).toEqual([
      { seat: 0, position: "left" },
      { seat: 2, position: "right" },
    ]);
    expect(seatPositions(2, 1)).toEqual([{ seat: 0, position: "across" }]);
  });

  it("faixa do fim da mão: quem bateu, de quê e quantos pontos; sem travessão", () => {
    const s = must(playTile(game({ hands: { a: [T(3, 3)], b: [T(0, 0), T(1, 2)] }, chain: [[6, 3]], boneyard: [] }), "a", T(3, 3))).state;
    const html = renderToStaticMarkup(<ResultBanner view={toView(s, "a")} me="a" decided={false} />);
    expect(html).toContain("Você bateu de carroça!");
    expect(html).toContain("carroça: +2 pontos");
    expect(html).not.toMatch(/[—–]/);
    const lock = must(playTile(game({ hands: { a: [T(6, 6), T(0, 1)], b: [T(1, 1), T(4, 4)] }, chain: [[2, 6]], boneyard: [] }), "a", T(6, 6))).state;
    const lockHtml = renderToStaticMarkup(<ResultBanner view={toView(lock, "b")} me="b" decided />);
    expect(lockHtml).toContain("Trancou!");
    expect(lockHtml).toContain("A 1");
    expect(lockHtml).toContain("Você 10");
    expect(lockHtml).toContain("+1 ponto pra A");
    expect(lockHtml).toContain("Fim da partida!");
  });
});
