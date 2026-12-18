import { describe, expect, it } from "vitest";
import { ANIME_PHOTOS, POKEMON_TYPES, SERIES, animePhoto, characterOf, deckPool, initials, pokemonArtwork } from "./catalog";
import { BOARD_SIZE } from "./engine";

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

  it("fotos só para personagens que existem", () => {
    for (const id of Object.keys(ANIME_PHOTOS)) expect(pool).toContain(id);
  });

  it("todo personagem de anime tem foto: miniatura do Fandom, com a imagem inteira de reserva", () => {
    for (const id of pool) {
      const c = characterOf(id)!;
      expect(c.image, id).toMatch(/^https:\/\/static\.wikia\.nocookie\.net\/[^/]+\/images\/.+\/revision\/latest\/scale-to-width-down\/\d+\?cb=\d+$/);
      expect(c.fallbackImage, id).toBe(c.image!.replace(/\/scale-to-width-down\/\d+/, ""));
    }
    // wide film stills get a bigger thumbnail (the card shows a narrow slice), and a custom focus where needed
    expect(characterOf("spider-miles")!.image).toContain("/scale-to-width-down/1000?");
    expect(characterOf("csm-denji")!.image).toContain("/scale-to-width-down/400?");
    expect(characterOf("spider-pavitr")!.imagePosition).toBe("18% 40%");
    expect(characterOf("jojo-jotaro")!.imagePosition).toBeUndefined();
    expect(animePhoto("nao-existe")).toBeNull();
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
