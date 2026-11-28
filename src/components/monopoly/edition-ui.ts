// What the SCREEN knows about each edition (the rules and data live in src/lib/monopoly/editions): the route
// name, the room server and the board colors.

import type { EditionId } from "@/lib/monopoly/editions";

export interface EditionUI {
  id: EditionId;
  /** URL segment of the lobby/match and name of the room server (/parties/<party>/<room>). */
  slug: "monopoly" | "banco";
  party: "monopoly" | "banco";
  title: string;
  tagline: string;
  /** Background color of the squares and the middle of the board. */
  cell: string;
  /** Board lines. */
  line: string;
  /** Middle (center) of the board. */
  center: string;
  /** Dark text on top of the board paper. */
  ink: string;
  /** Accent color of the main buttons. */
  accent: string;
  accentHover: string;
  /** Color of the logo in the middle. */
  logo: string;
  /** Card deck emoji per deck (card square on the board). */
  deckIcon: { chance: string; chest: string };
  /** Back color of each deck. */
  deckColor: { chance: string; chest: string };
}

export const EDITION_UI: Record<EditionId, EditionUI> = {
  monopoly: {
    id: "monopoly",
    slug: "monopoly",
    party: "monopoly",
    title: "Monopoly",
    tagline: "Compre ruas, construa casas e hotéis e leve os amigos à falência.",
    cell: "#dcebd8",
    line: "#1f3b2b",
    center: "#c9e3cd",
    ink: "#12261b",
    accent: "bg-red-600 hover:bg-red-700",
    accentHover: "hover:bg-red-700",
    logo: "#d1242b",
    deckIcon: { chance: "❓", chest: "📦" },
    deckColor: { chance: "#f59e32", chest: "#3b82c4" },
  },
  banco: {
    id: "banco",
    slug: "banco",
    party: "banco",
    title: "Banco Imobiliário",
    tagline: "O clássico brasileiro: bairros, companhias e o Sorte ou Revés.",
    cell: "#f1f2cf",
    line: "#2b4a1f",
    center: "#d7e8b4",
    ink: "#1d2f12",
    accent: "bg-emerald-600 hover:bg-emerald-700",
    accentHover: "hover:bg-emerald-700",
    logo: "#0f7a3d",
    deckIcon: { chance: "🍀", chest: "🍀" },
    deckColor: { chance: "#16a34a", chest: "#16a34a" },
  },
};

export const lobbyHref = (e: EditionId) => `/lobby/${EDITION_UI[e].slug}`;
export const roomHref = (e: EditionId, code: string) => `/${EDITION_UI[e].slug}/${code}`;
