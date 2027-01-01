import type { Rule } from "@/components/roomkit/Rules";

export const RULES: readonly Rule[] = [
  { icon: "🧠", title: "O objetivo", text: "Junte mais pares que os outros. Todas as cartas começam viradas para baixo, e cada figura aparece duas vezes." },
  { icon: "👆", title: "Na sua vez", text: "Vire duas cartas, uma de cada vez. Todo mundo vê o que apareceu, então preste atenção na vez dos outros também." },
  { icon: "✨", title: "Achou o par?", text: "Ele é seu, e você joga de novo." },
  { icon: "🙈", title: "Errou?", text: "As duas ficam à vista por um instante, voltam para baixo e a vez passa." },
  { icon: "⏰", title: "Tempo", text: "São 20 segundos para virar cada carta. Se acabar, a vez passa." },
  { icon: "🏆", title: "Empate", text: "Ganha quem fez a maior sequência de pares. Se ainda empatar, quem errou menos." },
  { icon: "🎴", title: "Baralhos", text: "Bichos, Comidas e Passeio têm figuras bem diferentes. Os Azulejos são parecidos de propósito: é o baralho difícil." },
  { icon: "🤖", title: "Bots", text: "Só lembram do que foi mostrado na mesa: os fáceis esquecem quase tudo, os difíceis quase nada." },
];
