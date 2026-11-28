import { expect, test, describe, it } from 'vitest';
import {
  createInitialState,
  startNextRound,
  handleBet,
  handlePlayCard,
  handleShuffleAndDeal,
  GameState,
} from './state-machine';
import { Card } from './rules';

describe('Game Integration Tests (End-to-End)', () => {
  test('Simulate full round and game over', () => {
    // 1. Initial Players setup
    const initialPlayers = [
      { id: '1', name: 'Alice', isHost: true },
      { id: '2', name: 'Bob', isHost: false },
      { id: '3', name: 'Charlie', isHost: false },
    ];

    // Creates the initial state
    let state = createInitialState(initialPlayers);
    expect(state.phase).toBe('waiting');

    // 2. Starts the first round (1 card) -> Goes to shuffling
    state = startNextRound(state);
    expect(state.phase).toBe('shuffling');

    // The first round of the match is always shuffled by the host (Alice, index 0)
    expect(state.players[state.dealerIndex].name).toBe('Alice');
    state = handleShuffleAndDeal(state, '1');

    expect(state.phase).toBe('betting');
    expect(state.currentRoundCards).toBe(1);
    expect(state.players[0].cards.length).toBe(1);
    expect(state.vira).not.toBeNull();

    // 3. Betting Phase
    // Dealer is Alice (index 0), so whoever bets first is Bob (index 1)
    expect(state.players[state.currentPlayerIndex].name).toBe('Bob');
    state = handleBet(state, '2', 0); // Bob bets 0

    expect(state.players[state.currentPlayerIndex].name).toBe('Charlie');
    state = handleBet(state, '3', 1); // Charlie bets 1

    // Alice is the dealer and makes the last bet: sum of Bob+Charlie = 1.
    // Betting 0 would close the sum at 1 (= currentRoundCards), so it is forbidden.
    expect(state.players[state.currentPlayerIndex].name).toBe('Alice');
    const rejected = handleBet(state, '1', 0);
    expect(rejected.players[0].bet).toBeNull(); // bet refused, phase does not change
    expect(rejected.phase).toBe('betting');

    state = handleBet(state, '1', 1); // Alice bets 1 (only allowed value)

    // End of betting, switches to playing
    expect(state.phase).toBe('playing');

    // 4. Card-Playing Phase
    // The first to play is also Bob (index 1, first to bet)
    expect(state.players[state.currentPlayerIndex].name).toBe('Bob');
    state = handlePlayCard(state, '2', 0); // Bob plays

    expect(state.players[state.currentPlayerIndex].name).toBe('Charlie');
    state = handlePlayCard(state, '3', 0); // Charlie plays

    expect(state.players[state.currentPlayerIndex].name).toBe('Alice');
    state = handlePlayCard(state, '1', 0); // Alice plays her only card

    // Since everyone played, the trick (vaza) round ends
    // If they had only 1 card, the whole round also ends
    expect(state.phase).toBe('round_end');

    // Let's force the scores by changing the scoreboards to simulate an elimination in the next round
    state.players[0].score = 15; // Alice has 15
    state.players[1].score = 15; // Bob has 15
    state.players[2].score = 20; // Charlie died (lost)

    // Starts the next round -> shuffling. From here on the dealer rotates normally
    // (Alice was the dealer of round 1, so round 2 goes to Bob).
    state = startNextRound(state);
    expect(state.phase).toBe('shuffling');
    expect(state.players[state.dealerIndex].name).toBe('Bob');

    state = handleShuffleAndDeal(state, '2');

    // The state may go to game_over if only 1 or 2 are left and we want to validate.
    // In our logic, does the game continue until only 1 player is alive (points < 20)?
    // Let's simulate Bob's death too.
    state.players[1].score = 25; // Bob died

    state = startNextRound(state);
    // The current logic does not eliminate players by score (see tests in
    // state-machine.test.ts): the game only ends when the round would require more
    // cards than the 40-card deck holds. To force that end here,
    // we simulate that we have already reached the card cap.
    state.currentRoundCards = 15;
    state = startNextRound(state);

    // Since the next round would ask for more cards than the deck can hold, it ends.
    expect(state.phase).toBe('game_over');

    // The winner was Alice (lowest score)
    const sorted = [...state.players].sort((a, b) => a.score - b.score);
    expect(sorted[0].name).toBe('Alice');
  });
});

describe('Full round with multiple tricks', () => {
  it('lets the trick winner lead the next trick, and accumulates tricks/wonCards correctly', () => {
    // 3 players, 2 cards each (2 tricks in the round). P1 always plays the strongest
    // card, so it must win both tricks and close the round with 2 tricks.
    const vira: Card = { suit: 'diamonds', value: '4' }; // manilha = 5

    let state: GameState = {
      phase: 'playing',
      currentRoundCards: 2,
      roundDirection: 'up',
      dealerIndex: 2,
      currentPlayerIndex: 0, // P1 starts playing the first trick
      vira,
      tableCards: [],
      players: [
        { id: 'p1', name: 'P1', score: 0, bet: 2, tricks: 0, wonCards: [], cards: [
          { suit: 'clubs', value: '5' },   // manilha of paus (the strongest in the deck)
          { suit: 'hearts', value: '3' },  // highest normal card
        ] },
        { id: 'p2', name: 'P2', score: 0, bet: 0, tricks: 0, wonCards: [], cards: [
          { suit: 'hearts', value: '7' },
          { suit: 'spades', value: '6' },
        ] },
        { id: 'p3', name: 'P3', score: 0, bet: 0, tricks: 0, wonCards: [], cards: [
          { suit: 'clubs', value: 'K' },
          { suit: 'diamonds', value: 'Q' },
        ] },
      ],
      maxCardsLimit: 5,
      endVote: null,
    };

    // Trick 1: P1 plays the manilha (wins right away), then P2 and P3.
    state = handlePlayCard(state, 'p1', 0); // manilha of paus
    expect(state.currentPlayerIndex).toBe(1);
    state = handlePlayCard(state, 'p2', 0);
    expect(state.currentPlayerIndex).toBe(2);
    state = handlePlayCard(state, 'p3', 0);

    // Trick 1 ends: P1 won, table cleared, P1 leads trick 2.
    expect(state.tableCards).toHaveLength(0);
    expect(state.currentPlayerIndex).toBe(0);
    expect(state.players[0].tricks).toBe(1);
    expect(state.players[0].wonCards).toHaveLength(1);
    expect(state.players[0].wonCards[0]).toHaveLength(3); // one card from each player
    expect(state.phase).toBe('playing'); // still 1 card left in each hand

    // Trick 2: P1 again with the strongest remaining card (3 of Copas).
    state = handlePlayCard(state, 'p1', 0);
    state = handlePlayCard(state, 'p2', 0);
    state = handlePlayCard(state, 'p3', 0);

    // Round over (empty hands). P1 made 2 tricks and bet 2 -> hits, 0 damage.
    expect(state.phase).toBe('round_end');
    expect(state.players[0].tricks).toBe(2);
    expect(state.players[0].wonCards).toHaveLength(2);
    expect(state.players[0].score).toBe(0);

    // P2 and P3 bet 0 and made 0 -> also hit, 0 damage.
    expect(state.players[1].tricks).toBe(0);
    expect(state.players[1].score).toBe(0);
    expect(state.players[2].tricks).toBe(0);
    expect(state.players[2].score).toBe(0);

    // The last trick stays visible on the table in 'round_end' (it is not cleared), giving
    // the UI time to show what the last player played before switching to the scoreboard.
    expect(state.tableCards).toHaveLength(3);
    expect(state.tableCards.map(tc => tc.playerId)).toEqual(['p1', 'p2', 'p3']);
  });
});

describe('Betting - closing rule holds across different round sizes', () => {
  it('always forbids exactly the one bet value that would close the round, for round sizes 1 through 4', () => {
    for (const cards of [1, 2, 3, 4]) {
      const players = ['a', 'b', 'c'].map((id) => ({
        id,
        name: id,
        score: 0,
        bet: null as number | null,
        tricks: 0,
        wonCards: [] as Card[][],
        cards: Array.from({ length: cards }, () => ({ suit: 'hearts', value: '4' }) as Card),
      }));

      let state: GameState = {
        phase: 'betting',
        currentRoundCards: cards,
        roundDirection: 'up',
        dealerIndex: 2, // 'c' is the dealer and makes the last bet
        currentPlayerIndex: 0,
        vira: { suit: 'diamonds', value: 'K' },
        tableCards: [],
        players,
        maxCardsLimit: 5,
        endVote: null,
      };

      state = handleBet(state, 'a', Math.min(1, cards));
      state = handleBet(state, 'b', 0);

      const sumSoFar = state.players.reduce((s, p) => s + (p.bet ?? 0), 0);
      const forbidden = cards - sumSoFar;

      if (forbidden >= 0 && forbidden <= cards) {
        const rejected = handleBet(state, 'c', forbidden);
        expect(rejected.players[2].bet).toBeNull();
        expect(rejected.phase).toBe('betting');
      }

      // Any other valid value in the range is accepted and closes the betting.
      const allowedValue = forbidden === 0 ? Math.min(1, cards) : 0;
      const accepted = handleBet(state, 'c', allowedValue);
      expect(accepted.players[2].bet).toBe(allowedValue);
      expect(accepted.phase).toBe('playing');
    }
  });
});

describe('Restarting a match after game_over', () => {
  it('resets scores, cards and bets, and has the host deal the first round again', () => {
    const players = [
      { id: '1', name: 'Alice' },
      { id: '2', name: 'Bob' },
    ];

    let state = createInitialState(players);
    state.players[0].score = 12;
    state.players[1].score = 20;
    state.phase = 'game_over';

    // "Começar Nova Partida" (Start New Match) -> same flow as the first game
    state = startNextRound(createInitialState(players));

    expect(state.phase).toBe('shuffling');
    expect(state.currentRoundCards).toBe(1);
    expect(state.players.every((p) => p.score === 0)).toBe(true);
    expect(state.players.every((p) => p.bet === null)).toBe(true);
    expect(state.players.every((p) => p.cards.length === 0)).toBe(true);
    // The host (index 0) is again the one who shuffles in round 1 of the new match.
    expect(state.dealerIndex).toBe(0);

    state = handleShuffleAndDeal(state, '1');
    expect(state.phase).toBe('betting');
    expect(state.players[0].cards).toHaveLength(1);
    expect(state.players[1].cards).toHaveLength(1);
  });
});
