import { MUST_SCANDAL, RANSOM, SCANDAL_COST } from "@/lib/conchavo/cards";
import type { Rule } from "@/components/roomkit/Rules";

export const CONCHAVO_RULES: readonly Rule[] = [
  { icon: "🤫", title: "Seus segredos", text: "Cada um começa com 2 aliados escondidos e 2 moedas. Perdeu os dois aliados, saiu. O último com aliado vence." },
  { icon: "🎭", title: "Na sua vez, uma ação", text: "Faça algo comum (bico, vaquinha, escândalo) ou diga que tem um personagem e use o poder dele. Pode ser mentira." },
  { icon: "☝️", title: "Duvido!", text: "Qualquer um pode duvidar. Era mentira: quem mentiu perde um aliado e nada acontece. Era verdade: quem duvidou perde, e a carta mostrada é trocada." },
  { icon: "✋", title: "Barrar", text: "Alguns personagens param a ação dos outros. Quem barra também pode estar mentindo, e também pode ser duvidado." },
  { icon: "📣", title: "Escândalo", text: `Paga ${SCANDAL_COST} moedas e o rival perde um aliado, sem defesa. Com ${MUST_SCANDAL} ou mais, é obrigatório.` },
  { icon: "🐂", title: "Boiada", text: `Custa 3 moedas. O rival perde um aliado, ou paga ${RANSOM} moedas pra desviar o gado.` },
  { icon: "🃏", title: "O baralho", text: "São 6 personagens, 3 cartas de cada. Conte as que já caíram: é assim que se pega um mentiroso." },
];
