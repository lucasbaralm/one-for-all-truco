// Small Adedonha labels shared by the lobby and the game screens.

export const ROUNDS_LABEL = (n: number) => `${n} ${n === 1 ? "rodada" : "rodadas"}`;
export const SECONDS_LABEL = (s: number) => (s % 60 === 0 ? `${s / 60} min` : `${s} s`);
export const POINTS_LABEL = (n: number) => `${n} ${n === 1 ? "ponto" : "pontos"}`;
