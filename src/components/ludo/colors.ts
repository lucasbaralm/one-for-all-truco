import type { LudoColor } from "@/lib/ludo/board";

export interface ColorTokens {
  main: string;
  light: string;
  dark: string;
  soft: string;
  /** Readable text on top of `main`. */
  ink: string;
}

export const LUDO_COLORS: Record<LudoColor, ColorTokens> = {
  red: { main: "#ef4444", light: "#fca5a5", dark: "#991b1b", soft: "#fee2e2", ink: "#ffffff" },
  green: { main: "#22c55e", light: "#86efac", dark: "#15803d", soft: "#dcfce7", ink: "#052e16" },
  blue: { main: "#3b82f6", light: "#93c5fd", dark: "#1d4ed8", soft: "#dbeafe", ink: "#ffffff" },
  yellow: { main: "#facc15", light: "#fde68a", dark: "#a16207", soft: "#fef9c3", ink: "#422006" },
};

/**\n * Screen corner where each color sits by default: 0 = top-left, 1 = top-right,\n * 2 = bottom-right, 3 = bottom-left (same order as the colors clockwise).\n */
export const CORNER_AREA = ["tl", "tr", "br", "bl"] as const;
