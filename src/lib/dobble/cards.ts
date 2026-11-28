// The Dobble (Spot It!) deck: 55 cards, 8 symbols on each, 57 symbols
// in total, and ANY pair of cards has exactly one symbol in common.
// This is a projective plane of order 7 (57 points, 57 lines, 8 points per
// line); the physical game uses 55 of the 57 lines.

export const ORDER = 7;
export const SYMBOLS_PER_CARD = ORDER + 1; // 8
export const SYMBOL_COUNT = ORDER * ORDER + ORDER + 1; // 57
export const DECK_SIZE = 55;

/**\n * Emojis (all with emoji presentation "by default", with no need for a\n * variation selector, so they show up colored on any system) very\n * distinct from each other. The index in the array IS the symbol id.\n */
export const SYMBOLS: readonly string[] = [
  // sky and weather
  "🌞", "🌙", "⭐", "⚡", "🔥", "💧", "🌈", "⛄", "🌊", "🌋",
  // plants and food
  "🍎", "🍋", "🍒", "🍇", "🍉", "🍌", "🍓", "🥕", "🌽", "🍄", "🌵", "🌳", "🌸", "🌻", "🍀", "🍕", "🍩",
  // animals
  "🐶", "🐱", "🐭", "🐰", "🦊", "🐻", "🐼", "🐸", "🐵", "🦁", "🐘", "🐢", "🐍", "🐙", "🐟", "🐞", "🦋", "🐝",
  // objects
  "🚗", "🚀", "⚓", "🔑", "🔔", "🎈", "🎁", "⚽", "🎲", "🎵", "💣", "💡",
];

/** The 57 possible cards (each one is a list of 8 symbol ids). */
export function buildAllCards(): number[][] {
  const n = ORDER;
  const cards: number[][] = [];

  // card 0: symbols 0..n
  cards.push(Array.from({ length: n + 1 }, (_, i) => i));

  // n cards that share symbol 0 (and nothing else among themselves)
  for (let j = 0; j < n; j++) {
    const card = [0];
    for (let k = 0; k < n; k++) card.push(n + 1 + n * j + k);
    cards.push(card);
  }

  // n*n remaining cards: symbol i (1..n) + one from each "group"
  for (let i = 1; i <= n; i++) {
    for (let j = 0; j < n; j++) {
      const card = [i];
      for (let k = 0; k < n; k++) card.push(n + 1 + n * k + ((i - 1) * k + j) % n);
      cards.push(card);
    }
  }
  return cards;
}

export const ALL_CARDS: readonly number[][] = buildAllCards();

/** The only symbol in common between two cards (card ids of the full deck). */
export function commonSymbol(a: number, b: number): number {
  const cardB = new Set(ALL_CARDS[b]);
  return ALL_CARDS[a].find((s) => cardB.has(s)) ?? -1;
}

export function cardHasSymbol(card: number, symbol: number): boolean {
  return ALL_CARDS[card]?.includes(symbol) ?? false;
}

/** Fisher-Yates shuffle with an injectable rng (tests use a fixed rng). */
export function shuffle<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Game deck: 55 of the 57 cards, in random order. */
export function newDeck(rng: () => number = Math.random): number[] {
  return shuffle(
    ALL_CARDS.map((_, i) => i),
    rng
  ).slice(0, DECK_SIZE);
}
