// When a symbol error coming from the server deserves a reaction on screen (card shaking,
// sound, vibration). An error that was ALREADY in the state when the screen opened (reconnection,
// reload) is old history and does not react; the first real error of the match
// reacts, even if nobody had made a mistake before.

/**\n * @param seen        last error already handled (null = no server view has arrived yet)\n * @param wrongSeq    number of the last error in the current state (undefined = nobody has erred yet)\n */
export function nextWrongReaction(seen: number | null, wrongSeq: number | undefined): { react: boolean; seen: number } {
  // First view: what is already there is not news.
  if (seen === null) return { react: false, seen: wrongSeq ?? 0 };
  if (wrongSeq === undefined || wrongSeq === seen) return { react: false, seen };
  return { react: true, seen: wrongSeq };
}
