import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DECK_BLURB,
  DECK_FACES,
  DECK_IDS,
  DECK_LABEL,
  DeckId,
  POKEMON_TYPES,
  QUESTION_IDEAS,
  SERIES,
  animePicture,
  characterOf,
  deckPicture,
  deckPool,
  deckSeries,
  initials,
  isDeck,
  pokemonArtwork,
} from "./catalog";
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

/** The decks of one series each: how many characters, which groups, and a few that must be there. */
const SERIES_DECKS: { deck: Exclude<DeckId, "pokemon" | "anime">; prefix: string; min: number; max: number; groups: string[]; must: string[] }[] = [
  {
    deck: "jojo",
    prefix: "jj-",
    min: 100,
    max: 130,
    groups: ["jojo1", "jojo2", "jojo3", "jojo4", "jojo5", "jojo6", "jojo7", "jojo8", "jojo9"],
    must: ["jj-jonathan-joestar", "jj-joseph-joestar", "jj-jotaro-kujo", "jj-josuke-higashikata", "jj-giorno-giovanna", "jj-jolyne-cujoh", "jj-johnny-joestar", "jj-gappy-josuke-8", "jj-jodio-joestar", "jj-dio-brando", "jj-yoshikage-kira", "jj-diavolo", "jj-enrico-pucci"],
  },
  {
    deck: "adventure",
    prefix: "at-",
    min: 190,
    max: 210,
    groups: ["at", "fionna"],
    must: ["at-finn", "at-jake", "at-princesa-jujuba", "at-marceline", "at-rei-gelado", "at-bmo", "at-fionna", "at-cake", "at-marshall-lee", "at-principe-chiclete", "at-lich"],
  },
  {
    deck: "arcane",
    prefix: "ar-",
    min: 50,
    max: 70,
    groups: ["zaun", "piltover", "noxus", "runeterra"],
    must: ["ar-jinx", "ar-vi", "ar-caitlyn", "ar-jayce", "ar-viktor", "ar-ekko", "ar-silco", "ar-vander", "ar-mel", "ar-ambessa", "ar-heimerdinger"],
  },
  {
    deck: "xmen",
    prefix: "xm-",
    min: 150,
    max: 150,
    groups: ["xheroes", "xvillains"],
    must: ["xm-wolverine", "xm-ciclope", "xm-jean-grey", "xm-tempestade", "xm-vampira", "xm-gambit", "xm-fera", "xm-professor-x", "xm-magneto", "xm-apocalipse"],
  },
];

describe("baralhos de uma série (JoJo, Hora de Aventura, Arcane, X-Men)", () => {
  for (const d of SERIES_DECKS) {
    describe(DECK_LABEL[d.deck], () => {
      const pool = deckPool(d.deck);

      it(`tem entre ${d.min} e ${d.max} personagens, ids e nomes únicos, e os principais estão lá`, () => {
        expect(pool.length).toBeGreaterThanOrEqual(d.min);
        expect(pool.length).toBeLessThanOrEqual(d.max);
        expect(new Set(pool).size).toBe(pool.length);
        const names = pool.map((id) => characterOf(id)!.name);
        expect(new Set(names).size).toBe(names.length);
        expect(names.every((n) => n.trim() === n && n.length >= 2 && !/[\u2013\u2014]/.test(n))).toBe(true);
        expect(pool.every((id) => id.startsWith(d.prefix) && /^[a-z0-9-]+$/.test(id))).toBe(true);
        for (const id of d.must) expect(pool).toContain(id);
      });

      it("cada personagem é de um grupo do baralho, que vira o selo da carta", () => {
        expect(deckSeries(d.deck).sort()).toEqual([...d.groups].sort());
        for (const id of pool) {
          const c = characterOf(id)!;
          expect(c.deck).toBe(d.deck);
          expect(SERIES[c.series!]).toBeDefined();
        }
        for (const g of d.groups) expect(pool.filter((id) => characterOf(id)!.series === g).length).toBeGreaterThanOrEqual(2);
      });

      it("toda foto está no próprio site (public/cara/<baralho>), nada vem de fora", () => {
        expect(deckPicture(d.deck, pool[0])).toBe(`/cara/${d.deck}/${pool[0]}.webp`);
        const missing = pool.map((id) => characterOf(id)!.image!).filter((src) => !src.startsWith(`/cara/${d.deck}/`) || !fs.existsSync(publicFile(src)));
        expect(missing).toEqual([]);
      });

      it("a lista de imagens do script cobre exatamente os personagens do baralho", () => {
        const sources = JSON.parse(fs.readFileSync(path.join(process.cwd(), "scripts", "cara-sources", `${d.deck}.json`), "utf8")) as Record<string, unknown[]>;
        expect(Object.keys(sources).sort()).toEqual([...pool].sort());
        for (const [p, cb] of Object.values(sources)) {
          expect(p).toMatch(/^[a-z]+\/images\/[0-9a-f]\/[0-9a-f]{2}\//);
          expect(cb).toMatch(/^\d+$/);
        }
      });
    });
  }
});

describe("todos os baralhos", () => {
  it("ids únicos entre baralhos (um id diz sozinho qual é o personagem)", () => {
    const all = DECK_IDS.flatMap((d) => deckPool(d));
    expect(new Set(all).size).toBe(all.length);
    for (const d of DECK_IDS) for (const id of deckPool(d)) expect(characterOf(id)!.deck).toBe(d);
  });

  it("todo baralho tem nome, texto, três rostos dele mesmo e ideias de pergunta, e dá mais de um tabuleiro", () => {
    for (const d of DECK_IDS) {
      expect(isDeck(d)).toBe(true);
      expect(DECK_LABEL[d].length).toBeGreaterThan(1);
      expect(DECK_BLURB[d].length).toBeGreaterThan(5);
      expect(DECK_FACES[d]).toHaveLength(3);
      for (const id of DECK_FACES[d]) expect(characterOf(id)?.deck).toBe(d);
      expect(QUESTION_IDEAS[d].length).toBeGreaterThanOrEqual(6);
      expect(deckPool(d).length).toBeGreaterThan(BOARD_SIZE);
    }
    expect(isDeck("naruto")).toBe(false);
    expect(deckSeries("pokemon")).toEqual([]);
  });
});
