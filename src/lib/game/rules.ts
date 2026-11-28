export type Suit = 'hearts' | 'spades' | 'diamonds' | 'clubs';
export type Value = '4' | '5' | '6' | '7' | 'Q' | 'J' | 'K' | 'A' | '2' | '3';

export interface Card {
  suit: Suit;
  value: Value;
}

const VALUES: Value[] = ['4', '5', '6', '7', 'Q', 'J', 'K', 'A', '2', '3'];
const SUITS: Suit[] = ['diamonds', 'spades', 'hearts', 'clubs'];

// The base strength of the cards in Truco (higher index = stronger)
const BASE_VALUE_STRENGTH: Record<Value, number> = {
  '4': 1, '5': 2, '6': 3, '7': 4, 'Q': 5, 'J': 6, 'K': 7, 'A': 8, '2': 9, '3': 10
};

// Suit strength: used both to break ties between manilhas and to break ties
// in value between normal cards (e.g. two "2"s that are not manilhas): Ouros < Espadas
// < Copas < Paus always, it never "melts" (ties) by suit.
const SUIT_STRENGTH: Record<Suit, number> = {
  'diamonds': 1, // Ouros / Pica-fumo
  'spades': 2,   // Espadilha
  'hearts': 3,   // Copas
  'clubs': 4     // Zap
};

/**
 * Creates a clean Truco deck with 40 cards.
 */
export function generateDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const value of VALUES) {
      deck.push({ suit, value });
    }
  }
  return deck;
}

/**
 * Shuffles the card array (Fisher-Yates)
 */
export function shuffleDeck(deck: Card[]): Card[] {
  const shuffled = [...deck];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

/**
 * Returns the value of the card that will be the manilha, based on the vira.
 */
export function getManilhaValue(vira: Card): Value {
  const viraIndex = VALUES.indexOf(vira.value);
  // If the vira is '3' (last index), the manilha wraps back to '4' (first index)
  const manilhaIndex = (viraIndex + 1) % VALUES.length;
  return VALUES[manilhaIndex];
}

/**
 * Returns an absolute strength number for a card, allowing to compare which one wins the round.
 */
export function getCardStrength(card: Card, vira: Card): number {
  const manilhaValue = getManilhaValue(vira);

  // If it is a manilha, it gets a huge bonus (separate from any normal card)
  // + suit strength (Zap beats Copas, etc).
  if (card.value === manilhaValue) {
    return 1000 + SUIT_STRENGTH[card.suit];
  }

  // Normal cards: base value decides first, but a tie in value (e.g. two
  // "2"s that are not manilhas) is always broken by suit: Ouros < Espadas < Copas
  // < Paus, the same hierarchy as the manilha, never by who played first.
  // The *10 guarantees the suit (at most +4) never "leaks" into the next value.
  return BASE_VALUE_STRENGTH[card.value] * 10 + SUIT_STRENGTH[card.suit];
}

/**
 * Finds which card wins a round (trick, "vaza").
 * Whoever played the strongest card wins. A tie in VALUE (e.g. two '3's, neither
 * being a manilha) never "melts"; it is broken by suit (Ouros < Espadas < Copas
 * < Paus), same as the hierarchy used among manilhas. Since there are no two
 * identical cards (same value AND suit) in a real deck, getCardStrength
 * guarantees a unique strength per card, so a real tie never happens.
 */
export function getWinningCardIndex(playedCards: Card[], vira: Card): number {
  if (playedCards.length === 0) return -1;
  
  let bestIndex = 0;
  let maxStrength = getCardStrength(playedCards[0], vira);
  
  for (let i = 1; i < playedCards.length; i++) {
    const strength = getCardStrength(playedCards[i], vira);
    if (strength > maxStrength) {
      maxStrength = strength;
      bestIndex = i;
    }
  }
  
  return bestIndex;
}
