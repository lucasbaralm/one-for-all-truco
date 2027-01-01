// Order and places of the scoreboard (pure). The same score shares the same place.

export interface Placed<P> {
  player: P;
  place: number;
  /** Places gained (positive) or lost with the last question. */
  moved: number;
}

const placeOf = (scores: readonly number[], score: number) => 1 + scores.filter((s) => s > score).length;

export function places<P extends { score: number; gain: number }>(players: readonly P[]): Placed<P>[] {
  const now = players.map((p) => p.score);
  const before = players.map((p) => p.score - p.gain);
  return players
    .map((player) => {
      const place = placeOf(now, player.score);
      return { player, place, moved: placeOf(before, player.score - player.gain) - place };
    })
    .sort((a, b) => b.player.score - a.player.score);
}

/** The scoreboard as it was before the last question: where the ranking starts its animation. */
export function placesBefore<P extends { score: number; gain: number }>(players: readonly P[]): Placed<P>[] {
  const score = (p: P) => p.score - p.gain;
  const before = players.map(score);
  return players.map((player) => ({ player, place: placeOf(before, score(player)), moved: 0 })).sort((a, b) => score(b.player) - score(a.player));
}
