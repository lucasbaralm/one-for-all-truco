// The people of Arraial do Cochicho: the six characters of Conchavo and what each one does. An original cast, made for
// this game. Three cards of each (18 in the deck); a card is a number and `charOf` says who it is.

export const CHARS = ["sanfoneiro", "fofoqueira", "trambiqueiro", "boiadeiro", "benzedeira", "delegada"] as const;
export type Char = (typeof CHARS)[number];
export const COPIES = 3;
export const DECK: readonly number[] = Array.from({ length: CHARS.length * COPIES }, (_, i) => i);
export const charOf = (card: number): Char => CHARS[card % CHARS.length];

export const ACTION_KINDS = ["bico", "vaquinha", "escandalo", "chapeu", "espiar", "trambique", "boiada", "benzer", "multa"] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];

export interface ActionRule {
  /** Who one has to say they have (null = anybody can do it, nobody can doubt it). */
  char: Char | null;
  cost: number;
  /** Aimed at one rival. */
  target: boolean;
  /** Characters that stop it. */
  blockers: readonly Char[];
  /** true = anybody may stop it; false = only the target. */
  anyBlocks?: boolean;
}

export const BICO_GAIN = 1;
export const VAQUINHA_GAIN = 2;
/** Sanfoneiro: how many rivals drop a coin in the hat. */
export const HAT_RIVALS = 2;
export const TRAMBIQUE_TAKE = 2;
/** What the target of the stampede can pay to turn it away. */
export const RANSOM = 5;
export const SCANDAL_COST = 8;
/** With this many coins the scandal is the only thing one can do. */
export const MUST_SCANDAL = 11;

export const ACTIONS: Record<ActionKind, ActionRule> = {
  bico: { char: null, cost: 0, target: false, blockers: [] },
  vaquinha: { char: null, cost: 0, target: false, blockers: ["delegada"], anyBlocks: true },
  escandalo: { char: null, cost: SCANDAL_COST, target: true, blockers: [] },
  chapeu: { char: "sanfoneiro", cost: 0, target: false, blockers: [] },
  espiar: { char: "fofoqueira", cost: 0, target: true, blockers: [] },
  trambique: { char: "trambiqueiro", cost: 0, target: true, blockers: ["fofoqueira", "delegada"] },
  boiada: { char: "boiadeiro", cost: 3, target: true, blockers: ["benzedeira"] },
  benzer: { char: "benzedeira", cost: 0, target: false, blockers: [] },
  multa: { char: "delegada", cost: 0, target: true, blockers: ["trambiqueiro"] },
};
