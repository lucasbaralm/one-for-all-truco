import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { POKEMON_TYPES, SERIES, animePicture, characterOf, deckPool, initials, pokemonArtwork } from "./catalog";
import { BOARD_SIZE } from "./engine";

/** The file under public/ that a picture path like /cara/anime/x.webp points to. */
const publicFile = (src: string) => path.join(process.cwd(), "public", ...src.split("/").filter(Boolean));

describe("baralho Pokémon", () => {
  const pool = deckPool("pokemon");

  it("tem as 1025 espécies, de #001 a #1025, com nome, tipos válidos e a arte oficial", () => {
    expect(pool).toHaveLength(1025);
    expect(characterOf("p1")!.name).toBe("Bulbasaur");
    expect(characterOf("p25")).toMatchObject({ name: "Pikachu", types: ["electric"], dex: 25, image: pokemonArtwork(25) });
    expect(characterOf("p6")!.types).toEqual(["fire", "flying"]);
    expect(characterOf("p1025")!.name).toBe("Pecharunt");
    for (const id of pool) {
      const c = characterOf(id)!;
      expect(c.name.length).toBeGreaterThan(1);
      expect(c.types!.length).toBeGreaterThanOrEqual(1);
      expect(c.types!.length).toBeLessThanOrEqual(2);
      for (const t of c.types!) expect(POKEMON_TYPES[t]).toBeDefined();
    }
  });

  it("nomes únicos (dá pra perguntar e chutar sem ambiguidade)", () => {
    const names = pool.map((id) => characterOf(id)!.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("toda arte está no próprio site (public/cara/pokemon), nada vem de fora", () => {
    expect(pokemonArtwork(25)).toBe("/cara/pokemon/25.webp");
    const missing = pool.map((id) => characterOf(id)!.image!).filter((src) => !src.startsWith("/cara/pokemon/") || !fs.existsSync(publicFile(src)));
    expect(missing).toEqual([]);
  });
});

describe("baralho Anime", () => {
  const pool = deckPool("anime");

  it("tem as 7 séries (com JoJo), nomes e ids únicos, e personagens suficientes pro tabuleiro", () => {
    expect(pool.length).toBeGreaterThanOrEqual(BOARD_SIZE * 2);
    expect(new Set(pool).size).toBe(pool.length);
    const names = pool.map((id) => characterOf(id)!.name);
    expect(new Set(names).size).toBe(names.length);
    const bySeries = new Map<string, number>();
    for (const id of pool) {
      const s = characterOf(id)!.series!;
      expect(SERIES[s]).toBeDefined();
      bySeries.set(s, (bySeries.get(s) ?? 0) + 1);
    }
    expect([...bySeries.keys()].sort()).toEqual(["arcane", "csm", "fionna", "frieren", "jojo", "spider", "xmen"]);
    for (const n of bySeries.values()) expect(n).toBeGreaterThanOrEqual(10);
    // the JoJo of every part is there
    for (const id of ["jojo-jonathan", "jojo-joseph", "jojo-jotaro", "jojo-josuke", "jojo-giorno", "jojo-jolyne", "jojo-johnny", "jojo-gappy", "jojo-jodio"]) expect(pool).toContain(id);
  });

  it("todo personagem de anime tem foto no próprio site (public/cara/anime), nada vem de fora", () => {
    expect(animePicture("arcane-jinx")).toBe("/cara/anime/arcane-jinx.webp");
    const missing = pool.map((id) => characterOf(id)!.image!).filter((src) => !src.startsWith("/cara/anime/") || !fs.existsSync(publicFile(src)));
    expect(missing).toEqual([]);
  });

  it("o script das imagens cobre exatamente os personagens do baralho", () => {
    const script = fs.readFileSync(path.join(process.cwd(), "scripts", "build-cara-images.mjs"), "utf8");
    const ids = [...script.matchAll(/^ {2}"([a-z0-9-]+)": \[/gm)].map((m) => m[1]);
    expect(ids.sort()).toEqual([...pool].sort());
  });

  it("iniciais para a carta sem foto", () => {
    expect(initials("Miles Morales")).toBe("MM");
    expect(initials("Gappy (Josuke 8)")).toBe("G");
    expect(initials("Porco-Aranha")).toBe("PA");
    expect(initials("Übel")).toBe("Ü");
  });

  it("id desconhecido não quebra", () => {
    expect(characterOf("nada")).toBeNull();
  });
});
