// Format of the messages exchanged with the room server
// (party/server.ts). Shared between client and server so the two
// sides don't drift apart.
import type { ChangeGameMessage } from '../party-codes';
import type { FodinhaLobby } from './lobby';
import { Card } from './rules';
import { GameState, ShuffleStyle } from './state-machine';

export type ClientMessage =
  // The waiting room: take a seat, drag the seats, leave, and the host starts (after a match, anyone at the table).
  | { type: 'join'; name: string; avatarUrl?: string | null }
  | { type: 'leave' }
  | { type: 'reorder'; order: string[] }
  | { type: 'start' }
  // Starts with this exact list: the Test Mode (bots).
  | { type: 'start_game'; players: { id: string; name: string; avatarUrl?: string | null }[] }
  | { type: 'bet'; playerId: string; bet: number }
  | { type: 'play_card'; playerId: string; cardIndex: number }
  | { type: 'shuffle'; playerId: string; style: ShuffleStyle }
  | { type: 'vote_end'; playerId: string }
  | { type: 'emoji'; emoji: string; fromPlayerId: string }
  | { type: 'shuffle_announce'; dealerName: string; label: string }
  | ChangeGameMessage;

export type ServerMessage =
  | { type: 'lobby'; lobby: FodinhaLobby }
  | { type: 'state'; state: GameState }
  | { type: 'trick_result'; winnerId: string; cards: { playerId: string; card: Card }[] }
  | { type: 'emoji'; emoji: string; fromPlayerId: string }
  | { type: 'shuffle_announce'; dealerName: string; label: string };
