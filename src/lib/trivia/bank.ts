// The question bank, only for the server (config.ts explains why). A question's id is its theme and its place in the list.

import { THEMES, type ThemeId } from "./config";
import { brasil } from "./questions/brasil";
import { ciencia } from "./questions/ciencia";
import { comida } from "./questions/comida";
import { esportes } from "./questions/esportes";
import { geografia } from "./questions/geografia";
import { historia } from "./questions/historia";
import { musica } from "./questions/musica";
import { telas } from "./questions/telas";
import type { Difficulty, RawQuestion } from "./questions/types";

export interface BankQuestion {
  id: string;
  theme: ThemeId;
  difficulty: Difficulty;
  text: string;
  right: string;
  wrong: readonly [string, string, string];
}

const RAW: Record<ThemeId, readonly RawQuestion[]> = { brasil, geografia, historia, ciencia, esportes, telas, musica, comida };

export const BANK: Record<ThemeId, readonly BankQuestion[]> = Object.fromEntries(
  THEMES.map((theme) => [theme, RAW[theme].map(([difficulty, text, right, ...wrong], i): BankQuestion => ({ id: `${theme}-${i}`, theme, difficulty, text, right, wrong }))])
) as unknown as Record<ThemeId, readonly BankQuestion[]>;
