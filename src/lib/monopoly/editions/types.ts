// Types of the EDITIONS of the property buying and selling game: the engine (engine.ts) is a single one and reads
// everything that changes from one edition to another (board, cards, money, rules) from here. Today there are
// two: Monopoly (the classic American board) and Banco Imobiliário (the Brazilian version).

export type EditionId = "monopoly" | "banco";

/** Color groups of the streets. */
export type Group = "brown" | "sky" | "pink" | "orange" | "red" | "yellow" | "green" | "navy";

/** On-screen color of each group (strip on the board, tokens). */
export const GROUP_COLOR: Record<Group, string> = {
  brown: "#8b5a3c",
  sky: "#8fd3f4",
  pink: "#e95fa8",
  orange: "#f59e32",
  red: "#e23b3b",
  yellow: "#f4d03f",
  green: "#2e9e5b",
  navy: "#2c4fa8",
};

/** The deck a card square draws from: "chance" (Sorte) and "chest" (Caixa Comunitária). */
export type DeckId = "chance" | "chest";

export type RentSet = "railroad" | "utility" | "company";

export type Square =
  | { kind: "go"; name: string }
  | {
      kind: "street";
      name: string;
      group: Group;
      price: number;
      /** Rent: empty lot, 1, 2, 3, 4 houses and hotel. */
      rent: [number, number, number, number, number, number];
      houseCost: number;
    }
  | { kind: "railroad" | "utility" | "company"; name: string; price: number }
  | { kind: "card"; deck: DeckId }
  | { kind: "tax"; name: string; amount: number }
  /** Square that PAYS the player who lands on it (the "Lucros ou Dividendos" of Banco Imobiliário). */
  | { kind: "bonus"; name: string; amount: number }
  | { kind: "jail"; name: string }
  | { kind: "parking"; name: string }
  | { kind: "gotojail"; name: string };

/** Squares that can be owned (street, railroad, utility). */
export type OwnableSquare = Extract<Square, { price: number }>;

export type CardEffect =
  /** Goes to the square; if it passes start, collects the salary. */
  | { t: "advance"; to: number }
  /** Goes to the nearest square of that kind (free: can buy; owned: special rent). */
  | { t: "nearest"; kind: RentSet }
  | { t: "gain"; amount: number }
  | { t: "pay"; amount: number }
  /** Receives `amount` from each of the other players. */
  | { t: "gain_each"; amount: number }
  /** Pays `amount` to each of the other players. */
  | { t: "pay_each"; amount: number }
  | { t: "back"; n: number }
  | { t: "jail" }
  | { t: "jail_free" }
  | { t: "repairs"; house: number; hotel: number };

export interface Card {
  text: string;
  fx: CardEffect;
}

export interface Edition {
  id: EditionId;
  /** Name of the game on screen. */
  name: string;
  /** Prefix of the value on screen ("$" or "R$ "). */
  currency: string;
  startCash: number;
  /** Salary for passing start. */
  salary: number;
  /** Jail bail. */
  bail: number;
  /** The square that does not lead to jail: where whoever is jailed sits, and the "Vá para a prisão" square. */
  jailIndex: number;
  goToJailIndex: number;
  squares: Square[];
  decks: Record<DeckId, Card[]>;
  deckNames: Record<DeckId, string>;
  /** Name of the get-out-of-jail card (shown in the history). */
  jailCardName: string;
  /** Rent by how many of the same kind the person has (index = quantity − 1). */
  railroadRent: number[];
  /** Multiple of the dice (index = quantity − 1). */
  utilityMultiplier: number[];
  companyRent: number[];
  /** Declined the purchase → auction among everyone? Otherwise, the square just stays free. */
  auction: boolean;
  /** Tokens (one emoji per seat at the table). */
  tokens: string[];
  /** Vocabulary specific to the edition. */
  words: { bank: string; go: string; jail: string; property: string };
}

export const HOUSES_TOTAL = 32;
export const HOTELS_TOTAL = 12;
