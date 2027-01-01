import type { Rule } from "@/components/roomkit/Rules";

export const SINUCA_RULES: readonly Rule[] = [
  { icon: "🎯", title: "Mirar", text: "Toque na mesa para apontar e arraste para girar a mira: quanto mais longe da branca, mais fino. As setinhas ao lado (ou as do teclado) acertam o detalhe." },
  { icon: "💪", title: "Tacar", text: "Puxe a barra de força para baixo e solte. Desistiu? Volte até em cima antes de soltar." },
  { icon: "🎱", title: "Lisas e listradas", text: "Depois da saída a mesa fica aberta. A primeira bola que cair sem falta decide: um lado mata as lisas (1 a 7), o outro as listradas (9 a 15). Matou uma sua, joga de novo." },
  { icon: "🟥", title: "Faltas", text: "Derrubar a branca, não acertar nada, tocar primeiro numa bola que não é sua, ou nenhuma bola chegar na tabela depois do toque. O outro lado põe a branca onde quiser: é só arrastar ela." },
  { icon: "🖤", title: "A 8 é a última", text: "Só vale depois de todas as suas. Matou a 8 antes da hora ou com falta, perdeu na hora. Se ela cair na saída, volta para a mesa." },
  { icon: "👥", title: "Em duplas", text: "Com 4 pessoas são duas duplas, e a vez passa por todos, um de cada lado. Cada vez que a dupla joga, é a vez do outro parceiro." },
  { icon: "⏱️", title: "O relógio", text: "São 45 segundos para tacar. Passou disso, é falta. Se muitas vezes seguidas ninguém matar nada, ganha quem tiver menos bolas na mesa." },
];
