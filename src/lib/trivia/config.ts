// Everything about Trivia that the screens may know: themes, choices, times and names. The question bank is NOT here (and
// this file must never import it): the answers may not travel in the site's JavaScript.

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 10;

export const THEMES = ["brasil", "geografia", "historia", "ciencia", "esportes", "telas", "musica", "comida"] as const;
export type ThemeId = (typeof THEMES)[number];
export const isTheme = (x: unknown): x is ThemeId => THEMES.includes(x as ThemeId);

export const THEME: Record<ThemeId, { label: string; emoji: string; color: string }> = {
  brasil: { label: "Brasil", emoji: "🦜", color: "#22c55e" },
  geografia: { label: "Geografia", emoji: "🌍", color: "#38bdf8" },
  historia: { label: "História", emoji: "🏛️", color: "#f59e0b" },
  ciencia: { label: "Ciência e Natureza", emoji: "🔬", color: "#2dd4bf" },
  esportes: { label: "Esportes", emoji: "🏅", color: "#fb923c" },
  telas: { label: "Cinema e TV", emoji: "🎬", color: "#f472b6" },
  musica: { label: "Música", emoji: "🎵", color: "#a78bfa" },
  comida: { label: "Comida e Costumes", emoji: "🍲", color: "#facc15" },
};

export const COUNT_CHOICES = [5, 10, 15, 20] as const;
export const SECONDS_CHOICES = [10, 15, 20] as const;
export const LETTERS = ["A", "B", "C", "D"] as const;

export const TIMING = {
  /** "Prepare-se", with the theme: longer before the first question. */
  FIRST_READY_MS: 3500,
  READY_MS: 2400,
  /** After the last answer, a breath before the reveal. */
  CLOSE_MS: 700,
  REVEAL_MS: 6000,
  RANKING_MS: 3800,
  /** Nobody waits for the bots once every person has answered: they answer one after the other, this far apart. */
  BOT_HURRY_MS: 150,
} as const;

export const POINTS = {
  /** A right answer: MAX at once, MIN at the last instant. */
  MAX: 1000,
  MIN: 500,
  /** Per right answer in a row after the first, up to STREAK_MAX. */
  STREAK: 50,
  STREAK_MAX: 200,
} as const;

/** Points of a right answer given `ms` after the question opened, being the `streak`th in a row (1 = no streak yet). */
export function pointsFor(ms: number, totalMs: number, streak: number, double: boolean): number {
  const left = 1 - Math.min(1, Math.max(0, ms / totalMs));
  const base = Math.round(POINTS.MIN + (POINTS.MAX - POINTS.MIN) * left);
  const bonus = Math.min(POINTS.STREAK_MAX, POINTS.STREAK * Math.max(0, streak - 1));
  return (base + bonus) * (double ? 2 : 1);
}

export const isLastQuestion = (s: { no: number; count: number }) => s.no === s.count;
