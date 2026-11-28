// Color of each player on the game screens with no "player color" in the rules (Dobble, Uno, Forca, Adedonha):
// helps see whose each history line and each card is. Comes from the player's seat at the table
// (stable during the match).

const PALETTE = ["#f472b6", "#38bdf8", "#a3e635", "#fb923c", "#c084fc", "#2dd4bf", "#f87171", "#facc15", "#818cf8", "#e2e8f0"];

export function playerColor(players: { id: string }[], id: string): string {
  const i = players.findIndex((p) => p.id === id);
  return PALETTE[(i < 0 ? 0 : i) % PALETTE.length];
}
