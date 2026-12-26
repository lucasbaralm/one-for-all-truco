// The waiting room of Fodinha: who is here, in which seat and who is the host. Lives on the room server
// (party/server.ts); the seats also say who plays the next match, so they stay up while a match is on.
// Pure functions, like the engines of the other games.

export interface FodinhaSeat {
  /** The verified name. */
  id: string;
  name: string;
  avatarUrl: string | null;
  connected: boolean;
}

export interface FodinhaLobby {
  hostId: string | null;
  /** In seat order (the order the turns follow). */
  players: FodinhaSeat[];
}

export const MIN_PLAYERS = 2;

export const emptyLobby = (): FodinhaLobby => ({ hostId: null, players: [] });

function withHost(lobby: FodinhaLobby): FodinhaLobby {
  if (lobby.players.some((p) => p.id === lobby.hostId)) return lobby;
  return { ...lobby, hostId: lobby.players[0]?.id ?? null };
}

export function takeSeat(lobby: FodinhaLobby, who: { id: string; avatarUrl: string | null }): FodinhaLobby {
  const seat: FodinhaSeat = { id: who.id, name: who.id, avatarUrl: who.avatarUrl, connected: true };
  const here = lobby.players.some((p) => p.id === who.id);
  return withHost({ ...lobby, players: here ? lobby.players.map((p) => (p.id === who.id ? seat : p)) : [...lobby.players, seat] });
}

export function setSeatConnected(lobby: FodinhaLobby, id: string, connected: boolean): FodinhaLobby {
  return { ...lobby, players: lobby.players.map((p) => (p.id === id ? { ...p, connected } : p)) };
}

export function leaveSeat(lobby: FodinhaLobby, id: string): FodinhaLobby {
  return withHost({ ...lobby, players: lobby.players.filter((p) => p.id !== id) });
}

/** The seats somebody dragged into place. Names that are not here are ignored; whoever is missing goes to the end. */
export function reorderSeats(lobby: FodinhaLobby, order: readonly unknown[]): FodinhaLobby {
  const wanted = [...new Set(order)].map((id) => lobby.players.find((p) => p.id === id)).filter((p) => p !== undefined);
  return { ...lobby, players: [...wanted, ...lobby.players.filter((p) => !wanted.includes(p))] };
}

/** Whoever dropped doesn't play the next match (and doesn't keep the seat). */
export function onlyConnected(lobby: FodinhaLobby): FodinhaLobby {
  return withHost({ ...lobby, players: lobby.players.filter((p) => p.connected) });
}
