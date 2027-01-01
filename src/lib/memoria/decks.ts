// The decks of Memória. Three of plain emoji and one of our own drawing: "Azulejos", tiles generated from a few shapes and
// colors (src/components/memoria/Azulejo.tsx), which look alike on purpose and make the hardest deck.

export const DECK_IDS = ["bichos", "comidas", "passeio", "azulejos"] as const;
export type DeckId = (typeof DECK_IDS)[number];

export const DECK_LABEL: Record<DeckId, string> = { bichos: "Bichos", comidas: "Comidas", passeio: "Passeio", azulejos: "Azulejos" };
export const DECK_BLURB: Record<DeckId, string> = {
  bichos: "Do quintal ao fundo do mar",
  comidas: "Da feira à sobremesa",
  passeio: "Transportes, lugares e brinquedos",
  azulejos: "Desenhos parecidos: o mais difícil",
};

/** Pairs every deck can provide (the biggest board). */
export const FACES = 24;

const EMOJI: Record<Exclude<DeckId, "azulejos">, readonly string[]> = {
  bichos: ["🐶", "🐱", "🐰", "🦊", "🐻", "🐼", "🐸", "🐵", "🐔", "🐧", "🦉", "🐴", "🐝", "🦋", "🐢", "🐙", "🦀", "🐬", "🦁", "🐮", "🐷", "🐨", "🦜", "🐘"],
  comidas: ["🍎", "🍌", "🍇", "🍉", "🍓", "🍍", "🥥", "🥑", "🌽", "🥕", "🍞", "🧀", "🍕", "🍔", "🌭", "🍿", "🍩", "🍪", "🎂", "🍫", "🍦", "☕", "🥚", "🍋"],
  passeio: ["🚗", "🚌", "🚲", "🚂", "🚀", "⛵", "🚁", "🎡", "🎈", "🎸", "⚽", "🏀", "🎨", "🎁", "🏠", "⛺", "🌋", "🌈", "⭐", "🌙", "☀️", "⛄", "🔑", "⏰"],
};

/** What is drawn on face `face` of a deck; null = the screen draws the tile itself. */
export const faceEmoji = (deck: DeckId, face: number): string | null => (deck === "azulejos" ? null : EMOJI[deck][face]);
export const isDeck = (v: unknown): v is DeckId => DECK_IDS.includes(v as DeckId);
