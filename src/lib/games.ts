// The catalog of games as ROOMS: what the room servers and the screens need to know to list a room, open one of another
// game and send people there. Pure data with no imports from the engines (the home page and the Worker both load it);
// games.test.ts checks the seat limits against each engine.

import type { Game } from "./matchHistory";

export type { Game };

export interface GameInfo {
  label: string;
  /** Segment of the room server URL (/parties/<party>/<room>): the Worker binding, in lower case. */
  party: string;
  /** Segment of the match page (/<route>/<room>). */
  route: string;
  /** Seats. `max: null` = no limit. */
  min: number;
  max: number | null;
  accent: string;
  emoji: string;
}

export const GAMES: Record<Game, GameInfo> = {
  fodinha: { label: "Fodinha", party: "main", route: "game", min: 2, max: null, accent: "#ef4444", emoji: "🃏" },
  ludo: { label: "Ludo", party: "ludo", route: "ludo", min: 2, max: 4, accent: "#3b82f6", emoji: "🎲" },
  dobble: { label: "Dobble", party: "dobble", route: "dobble", min: 2, max: 8, accent: "#6366f1", emoji: "👀" },
  uno: { label: "Uno", party: "uno", route: "uno", min: 2, max: 8, accent: "#eab308", emoji: "🌈" },
  forca: { label: "Forca", party: "forca", route: "forca", min: 2, max: 4, accent: "#10b981", emoji: "🔤" },
  mimica: { label: "Mímica Love Songs", party: "mimica", route: "mimica", min: 2, max: 8, accent: "#ec4899", emoji: "🎭" },
  monopoly: { label: "Monopoly", party: "monopoly", route: "monopoly", min: 2, max: 6, accent: "#d1242b", emoji: "🎩" },
  banco: { label: "Banco Imobiliário", party: "banco", route: "banco", min: 2, max: 6, accent: "#16a34a", emoji: "🏦" },
  domino: { label: "Dominó", party: "domino", route: "domino", min: 2, max: 4, accent: "#d97706", emoji: "🧩" },
  adedonha: { label: "Adedonha", party: "adedonha", route: "adedonha", min: 2, max: 10, accent: "#06b6d4", emoji: "✋" },
  cara: { label: "Cara a Cara", party: "cara", route: "cara", min: 2, max: 2, accent: "#e11d48", emoji: "🕵️" },
  rabisco: { label: "Rabisco", party: "rabisco", route: "rabisco", min: 2, max: 10, accent: "#ea580c", emoji: "✏️" },
  conchavo: { label: "Conchavo", party: "conchavo", route: "conchavo", min: 2, max: 6, accent: "#b45309", emoji: "🤫" },
  memoria: { label: "Memória", party: "memoria", route: "memoria", min: 2, max: 6, accent: "#0d9488", emoji: "🧠" },
  damas: { label: "Damas", party: "damas", route: "damas", min: 2, max: 2, accent: "#b4532a", emoji: "👑" },
  minas: { label: "Campo Minado", party: "minas", route: "minas", min: 2, max: 6, accent: "#4d7c0f", emoji: "💣" },
  vinteum: { label: "Vinte e Um", party: "vinteum", route: "vinteum", min: 2, max: 6, accent: "#047857", emoji: "♠️" },
  botao: { label: "Futebol de Botão", party: "botao", route: "botao", min: 2, max: 2, accent: "#15803d", emoji: "⚽" },
  sinuca: { label: "Sinuca", party: "sinuca", route: "sinuca", min: 2, max: 4, accent: "#0f766e", emoji: "🎱" },
  minigolfe: { label: "Minigolfe", party: "minigolfe", route: "minigolfe", min: 2, max: 8, accent: "#65a30d", emoji: "⛳" },
  trivia: { label: "Trivia", party: "trivia", route: "trivia", min: 2, max: 10, accent: "#7c3aed", emoji: "💡" },
};

export const GAME_IDS = Object.keys(GAMES) as Game[];

export const isGame = (v: unknown): v is Game => typeof v === "string" && Object.prototype.hasOwnProperty.call(GAMES, v);

/** The game a room server party belongs to ("main" is Fodinha). */
export const gameOfParty = (party: string): Game | null => GAME_IDS.find((g) => GAMES[g].party === party) ?? null;

export const roomPath = (game: Game, room: string) => `/${GAMES[game].route}/${encodeURIComponent(room)}`;

/** "2 a 4 jogadores", "2 jogadores", "2 ou mais jogadores". */
export function seatsLabel(game: Game): string {
  const { min, max } = GAMES[game];
  if (max === null) return `${min} ou mais jogadores`;
  return min === max ? `${max} jogadores` : `${min} a ${max} jogadores`;
}

/** How many of `people` would only watch in that game (more people than seats). */
export function watchersIn(game: Game, people: number): number {
  const { max } = GAMES[game];
  return max === null ? 0 : Math.max(0, people - max);
}

const CODE_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function randomRoomCode(length = 4, rng: () => number = Math.random): string {
  let code = "";
  for (let i = 0; i < length; i++) code += CODE_LETTERS.charAt(Math.floor(rng() * CODE_LETTERS.length));
  return code;
}
