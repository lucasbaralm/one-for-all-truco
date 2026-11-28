import { describe, it, expect } from 'vitest';
import { createInitialState, startNextRound, handleBet, handlePlayCard, handleShuffleAndDeal, voteToEndMatch, GameState } from './state-machine';
import { PlayerPresence } from '@/components/game/RoomManager';
import { Card, generateDeck } from './rules';

describe('State Machine - Setup', () => {
  const mockPlayers: PlayerPresence[] = [
    { id: '1', name: 'Alice', joinedAt: '2023-01-01T00:00:00Z' },
    { id: '2', name: 'Bob', joinedAt: '2023-01-01T00:00:01Z' }
  ];

  it('should create initial state with correctly mapped players', () => {
    const state = createInitialState(mockPlayers);
    expect(state.players.length).toBe(2);
    expect(state.players[0].name).toBe('Alice');
    expect(state.players[0].score).toBe(0);
    expect(state.players[0].cards.length).toBe(0);
    expect(state.phase).toBe('waiting');
    expect(state.currentRoundCards).toBe(1);
  });

  it('should start first round with 1 card per player, dealt by the host', () => {
    let state = createInitialState(mockPlayers);
    state = startNextRound(state);

    expect(state.phase).toBe('shuffling');
    // The host (Alice, index 0) is always the one who shuffles the first round of the match.
    expect(state.dealerIndex).toBe(0);

    state = handleShuffleAndDeal(state, '1');

    expect(state.phase).toBe('betting');
    expect(state.currentRoundCards).toBe(1);
    expect(state.players[0].cards.length).toBe(1);
    expect(state.players[1].cards.length).toBe(1);
    expect(state.vira).toBeDefined();
  });

  it('should reject shuffle attempt from a non-dealer player', () => {
    let state = createInitialState(mockPlayers);
    state = startNextRound(state);

    const attempted = handleShuffleAndDeal(state, '2'); // Bob is not the dealer
    expect(attempted).toBe(state); // State unchanged
    expect(attempted.phase).toBe('shuffling');
  });

  it('should rotate the dealer to the next player on every round after the first', () => {
    let state = createInitialState(mockPlayers);
    state = startNextRound(state); // Round 1: dealer = Alice (0)
    expect(state.dealerIndex).toBe(0);
    state = handleShuffleAndDeal(state, '1');
    state = handleBet(state, '2', 0);
    // Alice (dealer) makes the last bet of the 1-card round: betting 1 would close
    // the sum at 1 (= currentRoundCards), so only 0 is allowed here.
    state = handleBet(state, '1', 0);
    state = handlePlayCard(state, '2', 0);
    state = handlePlayCard(state, '1', 0);
    expect(state.phase).toBe('round_end');
    // The last trick stays on the table in round_end, so the UI keeps it visible before the scoreboard.
    expect(state.tableCards).toHaveLength(2);

    state = startNextRound(state); // Round 2: dealer rotates to Bob (1)
    expect(state.dealerIndex).toBe(1);
    expect(state.currentRoundCards).toBe(2);
    expect(state.tableCards).toHaveLength(0); // cleared for the new round
  });
});

describe('State Machine - "Embaralhamento Supremo do Lucas"', () => {
  const mockPlayers: PlayerPresence[] = [
    { id: '1', name: 'Alice', joinedAt: '2023-01-01T00:00:00Z' },
    { id: '2', name: 'Bob', joinedAt: '2023-01-01T00:00:01Z' },
    { id: '3', name: 'Charlie', joinedAt: '2023-01-01T00:00:02Z' },
  ];

  it('deals cards straight off the raw (unshuffled) deck instead of randomizing', () => {
    let state = createInitialState(mockPlayers);
    state = startNextRound(state); // 1 card, dealer = Alice (host)
    state = handleShuffleAndDeal(state, '1', 'lucas_supreme');

    const rawDeck = generateDeck();
    // 3 players, 1 card each: the first 3 cards of the unshuffled deck,
    // in the players' order, and the vira is the next card.
    expect(state.players[0].cards).toEqual([rawDeck[0]]);
    expect(state.players[1].cards).toEqual([rawDeck[1]]);
    expect(state.players[2].cards).toEqual([rawDeck[2]]);
    expect(state.vira).toEqual(rawDeck[3]);
  });

  it('is deterministic across calls, unlike a real shuffle', () => {
    let stateA = createInitialState(mockPlayers);
    stateA = startNextRound(stateA);
    stateA = handleShuffleAndDeal(stateA, '1', 'lucas_supreme');

    let stateB = createInitialState(mockPlayers);
    stateB = startNextRound(stateB);
    stateB = handleShuffleAndDeal(stateB, '1', 'lucas_supreme');

    expect(stateA.players.map(p => p.cards)).toEqual(stateB.players.map(p => p.cards));
    expect(stateA.vira).toEqual(stateB.vira);
  });

  it('still only lets the current dealer trigger it', () => {
    let state = createInitialState(mockPlayers);
    state = startNextRound(state);

    const rejected = handleShuffleAndDeal(state, '2', 'lucas_supreme'); // Bob is not the dealer
    expect(rejected).toBe(state);
  });

  it('defaults to a real random shuffle when no style is given', () => {
    let stateA = createInitialState(mockPlayers);
    stateA = startNextRound(stateA);
    stateA = handleShuffleAndDeal(stateA, '1'); // no style: real shuffle

    let stateB = createInitialState(mockPlayers);
    stateB = startNextRound(stateB);
    stateB = handleShuffleAndDeal(stateB, '1');

    // Two rounds of real shuffle matching card by card is
    // astronomically unlikely, quite different from 'lucas_supreme'.
    expect(stateA.players.map(p => p.cards)).not.toEqual(stateB.players.map(p => p.cards));
  });
});

describe('State Machine - Gameplay Flow', () => {
  const mockPlayers: PlayerPresence[] = [
    { id: 'p1', name: 'P1', joinedAt: '1' },
    { id: 'p2', name: 'P2', joinedAt: '2' },
  ];

  it('should handle betting and transition to playing', () => {
    let state = createInitialState(mockPlayers);
    state = startNextRound(state); // -> shuffling, dealer = p1 (host)
    state = handleShuffleAndDeal(state, 'p1'); // -> betting

    // Dealer is p1 (index 0), so whoever bets first is p2 (index 1)
    expect(state.currentPlayerIndex).toBe(1);

    state = handleBet(state, 'p2', 0);
    expect(state.players[1].bet).toBe(0);
    expect(state.phase).toBe('betting');

    // p1 is the dealer and makes the last bet of the 1-card round.
    // Betting 1 would close the sum (0 + 1 = 1 card), so it is forbidden; only 0 is left.
    state = handleBet(state, 'p1', 1);
    expect(state.players[0].bet).toBeNull(); // Bet rejected, state did not change
    expect(state.phase).toBe('betting');

    state = handleBet(state, 'p1', 0);
    expect(state.players[0].bet).toBe(0);
    expect(state.phase).toBe('playing');

    // The first to play cards is whoever started betting
    expect(state.currentPlayerIndex).toBe(1);
  });

  it('should handle playing cards and trick evaluation', () => {
    // Force a controlled state
    const p1Card: Card = { suit: 'hearts', value: '4' };
    const p2Card: Card = { suit: 'spades', value: 'K' }; // K beats 4 (if not a manilha)
    const vira: Card = { suit: 'diamonds', value: '2' }; // Manilha is 3

    let state: GameState = {
      phase: 'playing',
      currentRoundCards: 1,
      roundDirection: 'up',
      dealerIndex: 0,
      currentPlayerIndex: 1, // P2 starts playing
      vira,
      tableCards: [],
      players: [
        { id: 'p1', name: 'P1', score: 0, cards: [p1Card], wonCards: [], bet: 0, tricks: 0 },
        { id: 'p2', name: 'P2', score: 0, cards: [p2Card], wonCards: [], bet: 1, tricks: 0 }
      ],
      maxCardsLimit: 5,
      endVote: null
    };

    // P2 plays
    state = handlePlayCard(state, 'p2', 0);
    expect(state.tableCards.length).toBe(1);
    expect(state.currentPlayerIndex).toBe(0); // Turn passed to P1
    expect(state.players[1].cards.length).toBe(0);

    // P1 plays
    state = handlePlayCard(state, 'p1', 0);

    // The trick is over! The K (P2) beats the 4 (P1)
    // P2 wins 1 trick, and the round ends (because it was a 1-card round)
    expect(state.phase).toBe('round_end');

    const p1Final = state.players.find(p => p.id === 'p1');
    const p2Final = state.players.find(p => p.id === 'p2');

    expect(p2Final?.tricks).toBe(1);
    expect(p1Final?.tricks).toBe(0);

    // Damage calculation:
    // P2 bet 1 and made 1 -> Takes 0 damage
    expect(p2Final?.score).toBe(0);
    // P1 bet 0 and made 0 -> Takes 0 damage
    expect(p1Final?.score).toBe(0);
  });

  it('should apply damage if bet is missed', () => {
    // Force a state where the player missed the bet
    const p1Card: Card = { suit: 'hearts', value: '7' };
    const p2Card: Card = { suit: 'spades', value: '4' };
    const vira: Card = { suit: 'diamonds', value: '2' };

    let state: GameState = {
      phase: 'playing',
      currentRoundCards: 1,
      roundDirection: 'up',
      dealerIndex: 0,
      currentPlayerIndex: 1, // P2 plays
      vira,
      tableCards: [],
      players: [
        { id: 'p1', name: 'P1', score: 5, cards: [p1Card], wonCards: [], bet: 1, tricks: 0 },
        { id: 'p2', name: 'P2', score: 2, cards: [p2Card], wonCards: [], bet: 1, tricks: 0 }
      ],
      maxCardsLimit: 5,
      endVote: null
    };

    state = handlePlayCard(state, 'p2', 0);
    state = handlePlayCard(state, 'p1', 0);

    // P1 (7) beats P2 (4)
    // P1 bet 1 and made 1 = +0 damage
    // P2 bet 1 and made 0 = +1 damage

    expect(state.phase).toBe('round_end');
    expect(state.players.find(p => p.id === 'p1')?.score).toBe(5); // 5 + 0
    expect(state.players.find(p => p.id === 'p2')?.score).toBe(3); // 2 + 1
  });
});

describe('State Machine - handleBet validation', () => {
  const baseState: GameState = {
    phase: 'betting',
    currentRoundCards: 2,
    roundDirection: 'up',
    dealerIndex: 1,
    currentPlayerIndex: 0,
    vira: { suit: 'diamonds', value: '4' },
    tableCards: [],
    players: [
      { id: 'p1', name: 'P1', score: 0, cards: [{ suit: 'hearts', value: '5' }, { suit: 'clubs', value: '6' }], wonCards: [], bet: null, tricks: 0 },
      { id: 'p2', name: 'P2', score: 0, cards: [{ suit: 'hearts', value: '7' }, { suit: 'clubs', value: 'Q' }], wonCards: [], bet: null, tricks: 0 },
    ],
    maxCardsLimit: 5,
    endVote: null,
  };

  it('should ignore a bet from a player who is not currently up', () => {
    const next = handleBet(baseState, 'p2', 1);
    expect(next).toBe(baseState);
  });

  it('should reject a negative bet', () => {
    const next = handleBet(baseState, 'p1', -1);
    expect(next).toBe(baseState);
    expect(next.players[0].bet).toBeNull();
  });

  it('should reject a bet greater than the number of cards in hand', () => {
    const next = handleBet(baseState, 'p1', 3); // only has 2 cards
    expect(next).toBe(baseState);
  });

  it('should reject a non-integer bet', () => {
    const next = handleBet(baseState, 'p1', 1.5);
    expect(next).toBe(baseState);
  });

  it('should accept a valid bet within range', () => {
    const next = handleBet(baseState, 'p1', 2);
    expect(next.players[0].bet).toBe(2);
  });

  it('should not let the closing bettor make the total equal the round card count', () => {
    const state = handleBet(baseState, 'p1', 1); // p2 is left, currentRoundCards = 2
    expect(state.players[0].bet).toBe(1);
    expect(state.currentPlayerIndex).toBe(1);

    // p2 betting 1 would close the sum at 2 (= currentRoundCards) -> forbidden
    const rejected = handleBet(state, 'p2', 1);
    expect(rejected.players[1].bet).toBeNull();
    expect(rejected.phase).toBe('betting');

    // Any other valid value is accepted
    const accepted = handleBet(state, 'p2', 0);
    expect(accepted.players[1].bet).toBe(0);
    expect(accepted.phase).toBe('playing');
  });

  it('should not restrict a bet that is not the closing bet of the round', () => {
    // p1 is the only one betting now; even if 2 closes the sum on its own, the rule
    // only applies to whoever makes the LAST bet; here p2 still has to bet afterwards.
    const next = handleBet(baseState, 'p1', 2);
    expect(next.players[0].bet).toBe(2);
  });
});

describe('State Machine - handlePlayCard validation', () => {
  const baseState: GameState = {
    phase: 'playing',
    currentRoundCards: 1,
    roundDirection: 'up',
    dealerIndex: 0,
    currentPlayerIndex: 0,
    vira: { suit: 'diamonds', value: '4' },
    tableCards: [],
    players: [
      { id: 'p1', name: 'P1', score: 0, cards: [{ suit: 'hearts', value: '5' }], wonCards: [], bet: 0, tricks: 0 },
      { id: 'p2', name: 'P2', score: 0, cards: [{ suit: 'clubs', value: '6' }], wonCards: [], bet: 0, tricks: 0 },
    ],
    maxCardsLimit: 5,
    endVote: null,
  };

  it('should ignore a play from a player who is not currently up', () => {
    const next = handlePlayCard(baseState, 'p2', 0);
    expect(next).toBe(baseState);
  });

  it('should ignore an out-of-range card index (too high)', () => {
    const next = handlePlayCard(baseState, 'p1', 5);
    expect(next).toBe(baseState);
    expect(next.players[0].cards.length).toBe(1);
  });

  it('should ignore a negative card index', () => {
    const next = handlePlayCard(baseState, 'p1', -1);
    expect(next).toBe(baseState);
  });

  it('should accept a valid card index', () => {
    const next = handlePlayCard(baseState, 'p1', 0);
    expect(next.players[0].cards.length).toBe(0);
    expect(next.tableCards.length).toBe(1);
  });
});

describe('State Machine - round escalation and game over', () => {
  it('should keep escalating the card count past maxCardsLimit until the deck itself runs out', () => {
    // maxCardsLimit is an unenforced legacy field: the real cap is the 40-card deck.
    // With 2 players, floor(39/2) = 19 cards is the real cap, well above maxCardsLimit (5).
    let state = createInitialState([
      { id: 'p1', name: 'P1' },
      { id: 'p2', name: 'P2' },
    ]);
    expect(state.maxCardsLimit).toBe(5);

    state = startNextRound(state); // round 1 (1 card)
    for (let i = 0; i < 10; i++) {
      // Forces the end of the round without playing, just to advance currentRoundCards
      state = { ...state, phase: 'round_end' } as GameState;
      state = startNextRound(state);
      if (state.phase === 'game_over') break;
    }

    // After going past 5 cards (the legacy "maxCardsLimit") the game continues normally
    expect(state.currentRoundCards).toBeGreaterThan(5);
    expect(state.phase).not.toBe('game_over');
  });

  it('should end the game once the next round would need more cards than the deck can deal', () => {
    let state = createInitialState([
      { id: 'p1', name: 'P1' },
      { id: 'p2', name: 'P2' },
      { id: 'p3', name: 'P3' },
    ]);
    // floor(39/3) = 13 cards is the real cap for 3 players.
    // Starts at 12: the next round asks for 13 (exactly the cap) and must be accepted.
    state = { ...startNextRound(state), currentRoundCards: 12, phase: 'round_end' } as GameState;
    state = startNextRound(state);
    expect(state.phase).not.toBe('game_over');
    expect(state.currentRoundCards).toBe(13);

    state = { ...state, phase: 'round_end' } as GameState;
    state = startNextRound(state); // would ask for 14 cards, exceeds the cap of 13
    expect(state.phase).toBe('game_over');
  });
});

describe('State Machine - voteToEndMatch', () => {
  const mockPlayers: PlayerPresence[] = [
    { id: '1', name: 'Alice', joinedAt: '1' },
    { id: '2', name: 'Bob', joinedAt: '2' },
    { id: '3', name: 'Charlie', joinedAt: '3' },
  ];

  it('starts a new vote with the first voter and does not end the match yet', () => {
    let state = createInitialState(mockPlayers);
    state = voteToEndMatch(state, '1', 3);
    expect(state.endVote?.votes).toEqual(['1']);
    expect(state.phase).not.toBe('game_over');
  });

  it('ends the match once at least half the CONNECTED players have voted (rounded up)', () => {
    let state = createInitialState(mockPlayers); // 3 players at the table, all connected -> needs 2 votes
    state = voteToEndMatch(state, '1', 3);
    expect(state.phase).not.toBe('game_over');

    state = voteToEndMatch(state, '2', 3);
    expect(state.phase).toBe('game_over');
    expect(state.endVote).toBeNull();
  });

  it('ends the match with exactly half the votes for an even number of connected players', () => {
    const evenPlayers: PlayerPresence[] = [
      { id: '1', name: 'Alice', joinedAt: '1' },
      { id: '2', name: 'Bob', joinedAt: '2' },
      { id: '3', name: 'Charlie', joinedAt: '3' },
      { id: '4', name: 'Dana', joinedAt: '4' },
    ];
    let state = createInitialState(evenPlayers); // 4 players -> needs 2 votes
    state = voteToEndMatch(state, '1', 4);
    expect(state.phase).not.toBe('game_over');
    state = voteToEndMatch(state, '2', 4);
    expect(state.phase).toBe('game_over');
  });

  it('bases the majority only on currently-connected players, not the whole roster', () => {
    // 4 players at the table (roster), but only 2 are connected now -> needs just 1 vote.
    const players: PlayerPresence[] = [
      { id: '1', name: 'Alice', joinedAt: '1' },
      { id: '2', name: 'Bob', joinedAt: '2' },
      { id: '3', name: 'Charlie', joinedAt: '3' },
      { id: '4', name: 'Dana', joinedAt: '4' },
    ];
    let state = createInitialState(players);
    state = voteToEndMatch(state, '1', 2); // only Alice and Bob connected
    expect(state.phase).toBe('game_over'); // 1 vote is already half of 2 connected
  });

  it('ignores a duplicate vote from the same player', () => {
    let state = createInitialState(mockPlayers);
    state = voteToEndMatch(state, '1', 3);
    state = voteToEndMatch(state, '1', 3); // votes again
    expect(state.endVote?.votes).toEqual(['1']);
    expect(state.phase).not.toBe('game_over');
  });

  it('ignores a vote from someone not at the table', () => {
    let state = createInitialState(mockPlayers);
    const next = voteToEndMatch(state, 'ghost', 3);
    expect(next).toBe(state);
  });

  it('does nothing once the match is already over', () => {
    let state = createInitialState(mockPlayers);
    state = { ...state, phase: 'game_over' };
    const next = voteToEndMatch(state, '1', 3);
    expect(next).toBe(state);
  });
});
