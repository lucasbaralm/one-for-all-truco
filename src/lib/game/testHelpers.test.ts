import { describe, it, expect } from 'vitest';
import { createTestState, playCards, placeBets, getTrickWinner } from './testHelpers';

describe('testHelpers — hearts-5 vs clubs-5, no manilha involved', () => {
  it('clubs-5 (Paus) beats hearts-5 (Copas), clubs played first', () => {
    const before = createTestState({
      vira: { suit: 'diamonds', value: 'J' }, // manilha is 'Q'; nothing here is a manilha
      hands: [
        { id: 'p1', cards: [{ suit: 'clubs', value: '5' }] },
        { id: 'p2', cards: [{ suit: 'hearts', value: '5' }] },
        { id: 'p3', cards: [{ suit: 'spades', value: '4' }] },
        { id: 'p4', cards: [{ suit: 'diamonds', value: '4' }] },
      ],
    });

    const after = playCards(before, [
      { playerId: 'p1', cardIndex: 0 }, // clubs-5
      { playerId: 'p2', cardIndex: 0 }, // hearts-5
      { playerId: 'p3', cardIndex: 0 }, // spades-4 (weaker, does not interfere)
      { playerId: 'p4', cardIndex: 0 }, // diamonds-4 (same)
    ]);

    expect(getTrickWinner(after, before)).toBe('p1');
  });

  it('clubs-5 (Paus) STILL beats hearts-5 (Copas) even played last — order never decides', () => {
    const before = createTestState({
      vira: { suit: 'diamonds', value: 'J' },
      hands: [
        { id: 'p1', cards: [{ suit: 'hearts', value: '5' }] },
        { id: 'p2', cards: [{ suit: 'spades', value: '4' }] },
        { id: 'p3', cards: [{ suit: 'diamonds', value: '4' }] },
        { id: 'p4', cards: [{ suit: 'clubs', value: '5' }] }, // plays last
      ],
    });

    const after = playCards(before, [
      { playerId: 'p1', cardIndex: 0 }, // hearts-5 first
      { playerId: 'p2', cardIndex: 0 },
      { playerId: 'p3', cardIndex: 0 },
      { playerId: 'p4', cardIndex: 0 }, // clubs-5 last; wins anyway
    ]);

    expect(getTrickWinner(after, before)).toBe('p4');
  });

  it('a manilha in the same trick still overrides the 5-pair suit tiebreak', () => {
    const before = createTestState({
      vira: { suit: 'diamonds', value: '5' }, // manilha is '6'
      hands: [
        { id: 'p1', cards: [{ suit: 'hearts', value: '5' }] },
        { id: 'p2', cards: [{ suit: 'clubs', value: '5' }] },
        { id: 'p3', cards: [{ suit: 'diamonds', value: '6' }] }, // weak manilha (Ouros)
        { id: 'p4', cards: [{ suit: 'spades', value: '4' }] },
      ],
    });

    const after = playCards(before, [
      { playerId: 'p1', cardIndex: 0 },
      { playerId: 'p2', cardIndex: 0 },
      { playerId: 'p3', cardIndex: 0 }, // manilha; wins even being Ouros (the weakest suit)
      { playerId: 'p4', cardIndex: 0 },
    ]);

    expect(getTrickWinner(after, before)).toBe('p3');
  });

  it('betting phase helper works too (sanity check for the framework itself)', () => {
    const before = createTestState({
      vira: { suit: 'diamonds', value: 'J' },
      phase: 'betting',
      hands: [
        { id: 'p1', cards: [{ suit: 'clubs', value: '5' }] },
        { id: 'p2', cards: [{ suit: 'hearts', value: '5' }] },
      ],
    });

    // 1 card in the round: whoever closes (p2) cannot leave the sum == 1, so
    // after p1 bets 0, only 0 is left for p2 (betting 1 would be the forbidden
    // "closing"), hence both betting 0 here on purpose.
    const afterBets = placeBets(before, [
      { playerId: 'p1', bet: 0 },
      { playerId: 'p2', bet: 0 },
    ]);

    expect(afterBets.phase).toBe('playing');
    expect(afterBets.players.map((p) => p.bet)).toEqual([0, 0]);
  });
});
