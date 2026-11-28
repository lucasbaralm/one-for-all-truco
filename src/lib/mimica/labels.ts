import type { SongKind } from "./catalog";

export const ROUNDS_LABEL = (n: number) => `${n} ${n === 1 ? "volta" : "voltas"}`;

/** Where the song is from (the card has 3 from Brazil and 1 from the world). */
export const KIND_LABEL: Record<SongKind, string> = { br: "Nacional", world: "Internacional" };
export const KIND_ICON: Record<SongKind, string> = { br: "🇧🇷", world: "🌎" };
