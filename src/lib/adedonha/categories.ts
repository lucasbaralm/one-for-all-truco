// Adedonha categories and letters, plus the text helpers for answers. Answers are compared with
// the same key as the Mimica titles (lowercase, no accents, no punctuation, no spaces), so
// "São Paulo", "sao paulo!" and "SãoPaulo" are the same answer, and "Évora" starts with E.

import { titleKey } from "../mimica/titles";

export interface Category {
  id: string;
  /** Full name (lobby chips, input labels, review cards). */
  label: string;
  /** Short name for tight spots (feed lines, player chips). */
  short: string;
}

/** The built-in list the host toggles in the lobby (in display order). */
export const CATALOG: readonly Category[] = [
  { id: "nome", label: "Nome", short: "Nome" },
  { id: "cep", label: "Cidade/Estado/País (CEP)", short: "CEP" },
  { id: "animal", label: "Animal", short: "Animal" },
  { id: "flv", label: "Fruta/Legume/Verdura", short: "Fruta/Legume/Verdura" },
  { id: "cor", label: "Cor", short: "Cor" },
  { id: "objeto", label: "Objeto", short: "Objeto" },
  { id: "profissao", label: "Profissão", short: "Profissão" },
  { id: "marca", label: "Marca", short: "Marca" },
  { id: "comida", label: "Comida", short: "Comida" },
  { id: "corpo", label: "Parte do corpo", short: "Parte do corpo" },
  { id: "filme", label: "Filme/Série", short: "Filme/Série" },
  { id: "mse", label: "Minha sogra é… (MSÉ)", short: "MSÉ" },
];

export const DEFAULT_CATEGORIES: readonly string[] = ["nome", "cep", "animal", "flv", "cor", "objeto", "profissao", "marca"];

export const MIN_CATEGORIES = 3;
export const MAX_CATEGORIES = 12;
export const MAX_CUSTOM = 4;
export const MAX_CUSTOM_CHARS = 24;
export const MAX_ANSWER_CHARS = 40;

export const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** Left out of the draw unless the host turns on "Letras difíceis". */
export const HARD_LETTERS = "KWXY";

/** Letters that can be drawn (without the hard ones unless `hard`). */
export function letterPool(hard: boolean): string[] {
  return [...ALPHABET].filter((l) => hard || !HARD_LETTERS.includes(l));
}

/** Key used to spot repeated answers: case, accents, punctuation and spaces don't matter. */
export const answerKey = (answer: string): string => titleKey(answer);

/** First letter or digit of the answer, uppercase and without accent ("Évora" gives "E"); null when there is none. */
export function firstLetter(answer: string): string | null {
  const key = titleKey(answer);
  return key ? key[0].toUpperCase() : null;
}

/** "ok" = starts with the round's letter; "letter" = starts with another one; "empty" = nothing written. */
export type AnswerCheck = "ok" | "empty" | "letter";

export function checkAnswer(answer: string | null | undefined, letter: string): AnswerCheck {
  const first = firstLetter(answer ?? "");
  if (!first) return "empty";
  return first === letter.toUpperCase() ? "ok" : "letter";
}

/** Counts as filled for STOP (anything that isn't blank, even if it's wrong). */
export const isFilled = (answer: string | null | undefined): boolean => !!answer && answer.trim().length > 0;

const CONTROL_CHARS = /\p{Cc}/gu;

/** What the server keeps of an answer: no control characters, trimmed, at most 40 characters. */
export function cleanAnswer(raw: string): string {
  const trimmed = raw.replace(CONTROL_CHARS, "").trim();
  return [...trimmed].slice(0, MAX_ANSWER_CHARS).join("").trim();
}

/** A custom category name: single spaces, 1 to 24 characters, with at least one letter or digit. Null when it doesn't work. */
export function cleanCategoryLabel(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const label = raw.replace(CONTROL_CHARS, "").replace(/\s+/g, " ").trim();
  if (!label || [...label].length > MAX_CUSTOM_CHARS || !titleKey(label)) return null;
  return label;
}
