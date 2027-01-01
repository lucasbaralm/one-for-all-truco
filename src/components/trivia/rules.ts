import type { Rule } from "@/components/roomkit/Rules";

export const TRIVIA_RULES: readonly Rule[] = [
  { icon: "💡", title: "A pergunta", text: "Quatro alternativas e só uma certa. Todo mundo responde ao mesmo tempo e em segredo, no toque ou no teclado (A a D, ou 1 a 4)." },
  { icon: "🔒", title: "Valeu, tá valendo", text: "A primeira resposta é a que conta: não dá pra trocar. Quando todos respondem, a certa aparece na hora." },
  { icon: "⚡", title: "Rapidez vale ponto", text: "Resposta certa vale de 1.000 pontos (na hora) a 500 (no último instante). Errada ou sem resposta: zero." },
  { icon: "🔥", title: "Sequência", text: "Cada acerto seguido depois do primeiro soma mais 50 pontos, até 200. Um erro zera a sequência." },
  { icon: "✨", title: "A última vale o dobro", text: "As perguntas vão ficando mais difíceis, e a última dobra os pontos: dá pra virar o jogo no fim." },
  { icon: "🏆", title: "Quem vence", text: "Quem somar mais pontos. Se dois dividirem o primeiro lugar, é empate." },
];
