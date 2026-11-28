import { ALL_CARDS, shuffle } from "@/lib/dobble/cards";
import { mulberry32 } from "@/lib/random";

// How a card's 8 symbols are laid out: one in the middle and seven around it,
// each with a different size and rotation (that is what makes Dobble hard).
// The draw uses the card id as a seed, so the SAME card always looks the
// same, on any screen and on every render.

export interface SymbolSpot {
  symbol: number;
  /** Center of the symbol, in % of the card diameter (0..100). */
  x: number;
  y: number;
  /** Side of the symbol's box, in % of the diameter. */
  size: number;
  /** Rotation in degrees. */
  rotate: number;
}

const cache = new Map<number, SymbolSpot[]>();

export function layoutCard(card: number): SymbolSpot[] {
  const cached = cache.get(card);
  if (cached) return cached;

  const rng = mulberry32(card * 7919 + 13);
  const symbols = shuffle(ALL_CARDS[card], rng);
  const jitter = (amount: number) => (rng() - 0.5) * 2 * amount;
  const scale = () => 0.82 + rng() * 0.36;

  const spots: SymbolSpot[] = [
    // the middle one (a little bigger)
    { symbol: symbols[0], x: 50 + jitter(1.5), y: 50 + jitter(1.5), size: 27 * scale(), rotate: jitter(110) },
  ];
  const start = rng() * Math.PI * 2;
  for (let i = 0; i < 7; i++) {
    const angle = start + (i / 7) * Math.PI * 2 + jitter(0.1);
    const radius = 33.5 + jitter(1.4);
    spots.push({
      symbol: symbols[i + 1],
      x: 50 + Math.cos(angle) * radius,
      y: 50 + Math.sin(angle) * radius,
      size: 24 * scale(),
      rotate: jitter(110),
    });
  }
  cache.set(card, spots);
  return spots;
}
