import { describe, it, expect } from 'vitest';
import { generateDeck, getWinningCardIndex, Card } from './rules';

describe('Rules - generateDeck', () => {
  it('should create a deck with exactly 40 cards', () => {
    const deck = generateDeck();
    expect(deck.length).toBe(40);
  });

  it('should not contain 8, 9 or 10', () => {
    const deck = generateDeck();
    // Use 'any' type to check for invalid values since TS statically knows they are invalid
    const invalidCards = deck.filter((c: any) => c.value === '8' || c.value === '9' || c.value === '10');
    expect(invalidCards.length).toBe(0);
  });

  it('should contain 4 suits for each valid value', () => {
    const deck = generateDeck();
    const values = ['4', '5', '6', '7', 'Q', 'J', 'K', 'A', '2', '3'];
    
    values.forEach(v => {
      const cardsOfValue = deck.filter(c => c.value === v);
      expect(cardsOfValue.length).toBe(4);
    });
  });
});

describe('Rules - getWinningCardIndex', () => {
  it('should return the index of the highest normal card when no manilhas are present', () => {
    const cards: Card[] = [
      { suit: 'hearts', value: '4' },
      { suit: 'clubs', value: '6' },
      { suit: 'spades', value: '5' }
    ];
    const vira: Card = { suit: 'diamonds', value: 'J' }; // The manilhas would be K
    
    // The 6 is the strongest among 4, 5, 6
    const winnerIdx = getWinningCardIndex(cards, vira);
    expect(winnerIdx).toBe(1); // '6' is at index 1
  });

  it('should handle manilhas correctly (Paus > Copas > Espadas > Ouros)', () => {
    const cards: Card[] = [
      { suit: 'diamonds', value: '5' }, // Manilha of Ouros
      { suit: 'clubs', value: '5' },    // Manilha of Paus (Strongest)
      { suit: 'hearts', value: '5' },   // Manilha of Copas
    ];
    const vira: Card = { suit: 'diamonds', value: '4' }; // Vira 4 -> Manilha is 5
    
    const winnerIdx = getWinningCardIndex(cards, vira);
    expect(winnerIdx).toBe(1); // '5' of Paus
  });

  it('should make manilhas beat any normal card', () => {
    const cards: Card[] = [
      { suit: 'spades', value: '3' }, // Highest normal card (3)
      { suit: 'diamonds', value: '2' }, // Normal card (2)
      { suit: 'hearts', value: '4' },   // Manilha (Vira 3 -> Manilha 4)
    ];
    const vira: Card = { suit: 'diamonds', value: '3' };
    
    const winnerIdx = getWinningCardIndex(cards, vira);
    expect(winnerIdx).toBe(2); // '4' of Copas beats the '3' of Espadas
  });

  it('should break same-value ties by suit strength, never by play order', () => {
    const cards: Card[] = [
      { suit: 'diamonds', value: 'K' }, // Tie in value with the next one, but Ouros is the weakest suit
      { suit: 'hearts', value: 'K' },   // Copas > Ouros, must win even playing later
      { suit: 'clubs', value: 'Q' }
    ];
    const vira: Card = { suit: 'diamonds', value: '4' }; // Manilha would be 5; no card here is a manilha

    const winnerIdx = getWinningCardIndex(cards, vira);
    expect(winnerIdx).toBe(1); // 'K' of Copas beats the 'K' of Ouros by suit
  });

  it('should let a later-played card of a stronger suit beat an earlier same-value card', () => {
    const cards: Card[] = [
      { suit: 'hearts', value: '2' }, // Played first
      { suit: 'clubs', value: '2' },  // Played later; Paus > Copas, must win anyway
    ];
    const vira: Card = { suit: 'diamonds', value: 'J' }; // Manilha would be Q; '2' is not a manilha here

    const winnerIdx = getWinningCardIndex(cards, vira);
    expect(winnerIdx).toBe(1); // 'clubs' wins by suit, not by play order
  });
});
