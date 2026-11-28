// Dominoes bots. Three levels:
//  • easy   plays any tile that fits, at random (and a random end).
//  • medium gets rid of heavy tiles and doubles early (they are the ones that hurt in a
//           lock and the hardest to place later), on the end that keeps more follow-ups.
//  • hard   the same, plus: keeps track of what was seen (the line, its own hand) and of the
//           passes and draws (who lacks which number), keeps variety in hand, leaves ends
//           the partner can follow and the next opponent cannot, and sets up a carroça,
//           lá-e-lô or cruzada finish when one is in reach.
//
// A bot only looks at what a real player sees: its own hand, the line, the counts and the
// public passes/draws (state.lacks). Never at the other hands or the boneyard.

import {
  BotLevel,
  DominoState,
  Ends,
  FINISH_POINTS,
  LegalMove,
  Side,
  currentPlayer,
  endsOf,
  finishOf,
  fitsSides,
  handPips,
  legalMoves,
  movesFor,
  partnerSeat,
} from "./engine";
import { TILES, hasNumber, isDouble, otherHalf, pipsOf, tileOf } from "./tiles";

type Rng = () => number;

export type BotAction = { type: "play"; tile: number; side: Side } | { type: "draw" } | { type: "pass" };

/** Ends of the line after this tile goes on `side`. */
export function endsAfter(ends: Ends | null, tile: number, side: Side): Ends {
  const t = tileOf(tile);
  if (!ends) return { left: t.a, right: t.b };
  return side === "left" ? { left: otherHalf(tile, ends.left), right: ends.right } : { left: ends.left, right: otherHalf(tile, ends.right) };
}

/** Distinct numbers in a hand. */
const variety = (hand: number[]) => new Set(hand.flatMap((t) => [tileOf(t).a, tileOf(t).b])).size;

const followUps = (hand: number[], ends: Ends) => movesFor(hand, ends).length;

/** Every (tile, end) pair; a tile that fits both ends with the same number counts once. */
function options(moves: LegalMove[], ends: Ends | null): { tile: number; side: Side }[] {
  const out: { tile: number; side: Side }[] = [];
  for (const m of moves) {
    if (m.sides.length === 2 && ends && ends.left === ends.right) out.push({ tile: m.tile, side: "right" });
    else for (const side of m.sides) out.push({ tile: m.tile, side });
  }
  return out;
}

/** What a bot sees: tiles it knows are out of anyone else's hand (the line + its own hand). */
function unknownTiles(state: DominoState, hand: number[]): number[] {
  const seen = new Set([...state.chain.map((p) => p.tile), ...hand]);
  return TILES.map((t) => t.id).filter((id) => !seen.has(id));
}

function mediumScore(hand: number[], tile: number, after: Ends): number {
  const rest = hand.filter((t) => t !== tile);
  return pipsOf(tile) + (isDouble(tile) ? 5 : 0) + 0.3 * followUps(rest, after);
}

function hardScore(state: DominoState, hand: number[], tile: number, after: Ends): number {
  const n = state.players.length;
  const seat = state.turn;
  const rest = hand.filter((t) => t !== tile);
  if (rest.length === 0) return 1000; // going out always wins the hand
  const unknown = unknownTiles(state, hand).filter((t) => t !== tile);
  const unknownWith = (k: number) => unknown.filter((t) => hasNumber(t, k)).length;
  const endNumbers = after.left === after.right ? [after.left] : [after.left, after.right];

  let s = 0.6 * pipsOf(tile) + (isDouble(tile) ? 4 : 0);
  s += 1.2 * variety(rest);
  s += 1.5 * Math.min(3, followUps(rest, after));
  // Numbers I still hold on the ends: I control the game.
  for (const k of endNumbers) s += 0.8 * rest.filter((t) => hasNumber(t, k)).length;

  // The next player: an opponent (always with 2 or 3; with 4, seats alternate partnerships).
  const next = state.players[(seat + 1) % n];
  const nextLacks = state.lacks[next.id] ?? [];
  let blocked = 0;
  for (const k of endNumbers) {
    if (nextLacks.includes(k) || unknownWith(k) === 0) {
      s += 3;
      blocked++;
    }
  }
  if (blocked === endNumbers.length) s += 5; // they have to pass (or draw)

  // The partner: avoid numbers they lack, favor the ones they have been playing.
  const ps = partnerSeat(n, seat);
  if (ps !== null) {
    const partner = state.players[ps];
    const pLacks = state.lacks[partner.id] ?? [];
    const playedByPartner = state.chain.filter((p) => p.by === partner.id).map((p) => p.tile);
    for (const k of endNumbers) {
      if (pLacks.includes(k)) s -= 3;
      else s += 1.2 * playedByPartner.filter((t) => hasNumber(t, k)).length + 0.3 * unknownWith(k);
    }
  }

  // One tile left after this move: does it go out next time, and with how many points? This
  // weighs more than everything else, so it goes for the carroça / lá-e-lô / cruzada.
  if (rest.length === 1) {
    const last = rest[0];
    s += fitsSides(last, after).length > 0 ? 10 * FINISH_POINTS[finishOf(last, after)] : -6;
  }

  // A move that locks the game (nobody else can follow): only if my side holds fewer pips.
  if (endNumbers.every((k) => unknownWith(k) === 0) && followUps(rest, after) === 0 && state.boneyard.length === 0) {
    const myPips = handPips(rest);
    const avg = unknown.length > 0 ? unknown.reduce((acc, t) => acc + pipsOf(t), 0) / unknown.length : 0;
    const others = state.players.filter((_, i) => i !== seat && i !== ps).reduce((acc, p) => acc + p.hand.length, 0);
    const partnerTiles = ps !== null ? state.players[ps].hand.length : 0;
    const mine = myPips + avg * partnerTiles;
    const theirs = avg * others;
    s += mine < theirs ? 8 : -8;
  }
  return s;
}

export function chooseBotAction(state: DominoState, botId: string, level: BotLevel, rng: Rng = Math.random): BotAction {
  const me = currentPlayer(state);
  if (state.phase !== "playing" || !me || me.id !== botId) return { type: "pass" };
  const moves = legalMoves(state, botId);
  if (moves.length === 0) return state.boneyard.length > 0 ? { type: "draw" } : { type: "pass" };

  const ends = endsOf(state.chain);
  const opts = options(moves, ends);
  if (level === "easy") return { type: "play", ...opts[Math.floor(rng() * opts.length)] };

  const scored = opts.map((o) => {
    const after = endsAfter(ends, o.tile, o.side);
    return { ...o, s: level === "medium" ? mediumScore(me.hand, o.tile, after) : hardScore(state, me.hand, o.tile, after) };
  });
  const best = Math.max(...scored.map((x) => x.s));
  const top = scored.filter((x) => x.s >= best - 1e-9);
  const pick = top[Math.floor(rng() * top.length)];
  return { type: "play", tile: pick.tile, side: pick.side };
}
