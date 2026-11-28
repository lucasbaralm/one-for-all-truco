import { Card, generateDeck, shuffleDeck, getWinningCardIndex } from './rules';

export type GamePhase = 'waiting' | 'shuffling' | 'betting' | 'playing' | 'round_end' | 'game_over';

export interface PlayerState {
  id: string;
  name: string;
  score: number;
  bet: number | null;
  tricks: number;
  cards: Card[];
  wonCards: Card[][]; // Piles of tricks won in the current round
  // undefined/null = no photo uploaded yet, the UI falls back to the default icon/initial.
  avatarUrl?: string | null;
}

export interface GameState {
  phase: GamePhase;
  players: PlayerState[];
  currentRoundCards: number;
  // Unused: in this variant the cards only go up to the deck limit, never down.
  roundDirection: 'up' | 'down';
  dealerIndex: number;
  currentPlayerIndex: number; // Whose turn it is to bet/play
  vira: Card | null;
  tableCards: { playerId: string; card: Card }[];
  // Not used to limit rounds: the real cap is dictated by generateDeck() (see startNextRound).
  maxCardsLimit: number;
  // Vote in progress to end the match early (needs at
  // least half the table). null = no active vote at the moment.
  endVote: { votes: string[] } | null;
}

/**
 * Creates the initial game state with the players who were in the lobby.
 */
export function createInitialState(playerPresence: { id: string, name: string, avatarUrl?: string | null }[]): GameState {
  return {
    phase: 'waiting',
    players: playerPresence.map(p => ({
      id: p.id,
      name: p.name,
      score: 0, // Each player starts with 0 points
      bet: null,
      tricks: 0,
      cards: [],
      wonCards: [],
      avatarUrl: p.avatarUrl,
    })),
    currentRoundCards: 1, // Starts with 1 card
    roundDirection: 'up',
    dealerIndex: 0, // The host starts dealing the cards
    currentPlayerIndex: 0, // In shuffling, the dealer is the one who acts
    vira: null,
    tableCards: [],
    maxCardsLimit: 5, // Goes up to 5 cards (default maximum of quick Fodinha)
    endVote: null,
  };
}

/**
 * Records a player's vote to end the match early.
 * Creates the vote if there isn't an active one yet. When at least half
 * of the players CONNECTED at the moment (rounding up) have voted, the
 * match ends immediately, no matter which phase it was in.
 *
 * `eligibleVoterCount` is decided by the caller (the UI, which knows who is
 * connected right now via presence); this function has no access to network/presence,
 * it only decides the rule on top of the number it receives.
 */
export function voteToEndMatch(state: GameState, playerId: string, eligibleVoterCount: number): GameState {
  if (state.phase === 'game_over') return state;
  if (!state.players.some(p => p.id === playerId)) return state;

  const currentVotes = state.endVote?.votes ?? [];
  if (currentVotes.includes(playerId)) return state; // already voted

  const votes = [...currentVotes, playerId];
  if (votes.length * 2 >= eligibleVoterCount) {
    return { ...state, phase: 'game_over', endVote: null };
  }
  return { ...state, endVote: { votes } };
}

export function startNextRound(state: GameState): GameState {
  // The host (dealerIndex 0) starts dealing in the first round of the match;
  // after that the dealer rotates normally to the next player each round.
  const nextDealerIndex = state.phase === 'waiting'
    ? state.dealerIndex
    : (state.dealerIndex + 1) % state.players.length;

  // Computes whether the number of cards goes up
  let newCardCount = state.currentRoundCards;

  if (state.phase !== 'waiting') {
    newCardCount++;
    // Real cap: how many cards per player fit in the 40-card deck, leaving 1 for the vira (turned-up card).
    const absoluteMax = Math.floor(39 / state.players.length);

    // If the next round would require more cards than the deck can hold, the game ends!
    if (newCardCount > absoluteMax) {
      return { ...state, phase: 'game_over' };
    }
  }

  // Prepares the players (resets cards, bets and tricks)
  const newPlayers = state.players.map(p => {
    return { ...p, cards: [], wonCards: [], bet: null, tricks: 0 };
  });

  return {
    ...state,
    phase: 'shuffling', // Now waits for the dealer to shuffle and deal
    players: newPlayers,
    currentRoundCards: newCardCount,
    roundDirection: 'up',
    dealerIndex: nextDealerIndex,
    currentPlayerIndex: nextDealerIndex, // Only the dealer acts in this phase
    vira: null,
    tableCards: [],
  };
}

export type ShuffleStyle = 'random' | 'lucas_supreme';

/**
 * Manual action of the dealer to shuffle and deal the cards.
 * The "Embaralhamento Supremo do Lucas" is a prank: it doesn't really
 * shuffle, it just takes the new deck in the order it was generated and deals
 * it that way, as if it had "stacked everything again on top"
 * without mixing anything.
 */
export function handleShuffleAndDeal(state: GameState, playerId: string, style: ShuffleStyle = 'random'): GameState {
  if (state.phase !== 'shuffling') return state;
  const currentPlayer = state.players[state.currentPlayerIndex];
  if (currentPlayer.id !== playerId) return state; // Only the dealer

  const deck = style === 'lucas_supreme' ? generateDeck() : shuffleDeck(generateDeck());
  let cardIndex = 0;
  
  const newPlayers = state.players.map(p => {
    const hand = deck.slice(cardIndex, cardIndex + state.currentRoundCards);
    cardIndex += state.currentRoundCards;
    return { ...p, cards: hand };
  });

  const vira = deck[cardIndex];
  const nextPlayerIndex = (state.dealerIndex + 1) % state.players.length;

  return {
    ...state,
    phase: 'betting',
    players: newPlayers,
    vira,
    currentPlayerIndex: nextPlayerIndex,
  };
}

/**
 * Records a player's bet.
 */
export function handleBet(state: GameState, playerId: string, bet: number): GameState {
  if (state.phase !== 'betting') return state;

  const currentPlayer = state.players[state.currentPlayerIndex];
  if (currentPlayer.id !== playerId) return state;

  // The bet must be a possible value: between 0 and the number of cards in hand.
  if (!Number.isInteger(bet) || bet < 0 || bet > currentPlayer.cards.length) return state;

  // "Closing" rule: whoever makes the last bet of the round cannot choose a value
  // that makes the sum of bets equal to the number of cards in the round: someone has to miss.
  const isClosingBet = state.players.filter(p => p.bet === null).length === 1;
  if (isClosingBet) {
    const sumOfOtherBets = state.players.reduce((sum, p) => sum + (p.bet ?? 0), 0);
    if (sumOfOtherBets + bet === state.currentRoundCards) return state;
  }

  const newPlayers = state.players.map(p =>
    p.id === playerId ? { ...p, bet } : p
  );

  // Checks whether everyone has already bet
  const nextPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
  const allBetted = newPlayers.every(p => p.bet !== null);

  if (allBetted) {
    // Switches to the card-playing phase and the first to play is the one who started betting
    const firstToPlay = (state.dealerIndex + 1) % state.players.length;
    return {
      ...state,
      phase: 'playing',
      players: newPlayers,
      currentPlayerIndex: firstToPlay
    };
  }

  return {
    ...state,
    players: newPlayers,
    currentPlayerIndex: nextPlayerIndex
  };
}

/**
 * Records a player's card play.
 */
export function handlePlayCard(state: GameState, playerId: string, cardIndexInHand: number): GameState {
  if (state.phase !== 'playing') return state;

  const currentPlayer = state.players[state.currentPlayerIndex];
  if (currentPlayer.id !== playerId) return state;

  // Only accepts an index that actually exists in the player's hand.
  if (cardIndexInHand < 0 || cardIndexInHand >= currentPlayer.cards.length) return state;

  const cardPlayed = currentPlayer.cards[cardIndexInHand];

  // Removes the card from the player's hand (deep copy to avoid mutations)
  const newPlayers = state.players.map(p => {
    if (p.id === playerId) {
      const newHand = p.cards.filter((_, idx) => idx !== cardIndexInHand);
      return { ...p, cards: newHand };
    }
    return p;
  });

  const newTableCards = [...state.tableCards, { playerId, card: cardPlayed }];

  // Checks whether the trick is over (everyone played 1 card)
  if (newTableCards.length === state.players.length) {
    const winningCardIdx = getWinningCardIndex(newTableCards.map(tc => tc.card), state.vira!);
    const winnerId = newTableCards[winningCardIdx].playerId;
    const winnerIndex = newPlayers.findIndex(p => p.id === winnerId);

    // Updates tricks and wonCards of the winner (IMMUTABLE, creates a new array)
    const playersAfterTrick = newPlayers.map((p, idx) => {
      if (idx === winnerIndex) {
        return {
          ...p,
          tricks: p.tricks + 1,
          wonCards: [...p.wonCards, newTableCards.map(tc => tc.card)], // deep push
        };
      }
      return p;
    });

    // Checks whether the round is over (no cards in hands)
    const outOfCards = playersAfterTrick.every(p => p.cards.length === 0);

    if (outOfCards) {
      // Computes the score: whoever missed the bet takes damage
      const playersWithScores = playersAfterTrick.map(p => {
        const damage = p.bet !== null && p.bet !== p.tricks
          ? Math.abs(p.bet - p.tricks)
          : 0;
        return { ...p, score: p.score + damage };
      });

      return {
        ...state,
        phase: 'round_end',
        players: playersWithScores,
        // Keeps the last trick on the table (does not clear it); the UI holds that trick
        // visible for a while before showing the scoreboard, to give time to
        // see what the last player played. startNextRound() clears it afterwards.
        tableCards: newTableCards,
      };
    }

    // There are still cards: clears the table, the winner plays first
    return {
      ...state,
      players: playersAfterTrick,
      tableCards: [],
      currentPlayerIndex: winnerIndex,
    };
  }

  // The trick is not over yet: next player
  const nextPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
  return {
    ...state,
    players: newPlayers,
    tableCards: newTableCards,
    currentPlayerIndex: nextPlayerIndex,
  };
}
