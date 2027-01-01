// The words of Conchavo: names of the characters and of what each one does.

import { ACTIONS, ActionKind, Char, MUST_SCANDAL, RANSOM, SCANDAL_COST } from "./cards";
import type { BotLevel } from "./engine";

export const BOT_LEVEL_LABEL: Record<BotLevel, string> = { easy: "Fácil", medium: "Médio", hard: "Difícil" };

export interface CharInfo {
  name: string;
  /** With the article: "o Sanfoneiro". */
  the: string;
  /** "ter ..." in the doubts: "um Sanfoneiro". */
  a: string;
  power: string;
  defense: string | null;
  color: string;
}

export const CHAR_INFO: Record<Char, CharInfo> = {
  sanfoneiro: { name: "Sanfoneiro", the: "o Sanfoneiro", a: "um Sanfoneiro", power: "Passa o chapéu: 1 moeda dos dois rivais mais ricos, e mais 1 da festa.", defense: null, color: "#d9480f" },
  fofoqueira: { name: "Fofoqueira", the: "a Fofoqueira", a: "uma Fofoqueira", power: "Espia um aliado escondido de um rival e ganha 1 moeda.", defense: "Barra o trambique.", color: "#9c36b5" },
  trambiqueiro: { name: "Trambiqueiro", the: "o Trambiqueiro", a: "um Trambiqueiro", power: "Passa a perna num rival e leva 2 moedas.", defense: "Barra a multa.", color: "#2b8a3e" },
  boiadeiro: { name: "Boiadeiro", the: "o Boiadeiro", a: "um Boiadeiro", power: `Paga ${ACTIONS.boiada.cost} e solta a boiada: o rival perde um aliado, ou paga ${RANSOM} pra desviar.`, defense: null, color: "#a61e4d" },
  benzedeira: { name: "Benzedeira", the: "a Benzedeira", a: "uma Benzedeira", power: "Compra 1 carta do baralho e devolve 1.", defense: "Barra a boiada.", color: "#0b7285" },
  delegada: { name: "Delegada", the: "a Delegada", a: "uma Delegada", power: "Multa um rival: ele perde metade das moedas e você fica com 1.", defense: "Barra a vaquinha e o trambique.", color: "#364fc7" },
};

export interface ActionInfo {
  name: string;
  icon: string;
  /** What it does, short enough for the button. */
  hint: string;
}

export const ACTION_INFO: Record<ActionKind, ActionInfo> = {
  bico: { name: "Fazer um bico", icon: "🧹", hint: "+1 moeda" },
  vaquinha: { name: "Fazer vaquinha", icon: "🐄", hint: "+2 moedas, a Delegada barra" },
  escandalo: { name: "Armar escândalo", icon: "📣", hint: `Paga ${SCANDAL_COST}: tira um aliado, sem defesa` },
  chapeu: { name: "Passar o chapéu", icon: "🎩", hint: "1 moeda dos 2 mais ricos +1" },
  espiar: { name: "Espiar", icon: "👀", hint: "Vê um aliado do rival +1 moeda" },
  trambique: { name: "Passar a perna", icon: "🃏", hint: "Leva 2 moedas de um rival" },
  boiada: { name: "Soltar a boiada", icon: "🐂", hint: `Paga ${ACTIONS.boiada.cost}: tira um aliado ou custa ${RANSOM}` },
  benzer: { name: "Benzer", icon: "🌿", hint: "Troca uma carta com o baralho" },
  multa: { name: "Multar", icon: "🚨", hint: "Rival perde metade, você ganha 1" },
};

export const MUST_SCANDAL_LABEL = `Com ${MUST_SCANDAL} moedas ou mais, o escândalo é obrigatório.`;
export const coins = (n: number) => `${n} ${n === 1 ? "moeda" : "moedas"}`;
