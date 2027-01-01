import type { Rule } from "@/components/roomkit/Rules";
import { GOLDEN_TURNS, MAX_TOUCHES, TURN_LIMIT } from "@/lib/botao/engine";

export const BOTAO_RULES: readonly Rule[] = [
  { icon: "👆", title: "O peteleco", text: "Na sua vez, puxe um botão seu pra trás, como um estilingue, e solte: ele vai pro outro lado. Quanto mais puxa, mais forte. Desistiu? Volte o dedo pra perto do botão antes de soltar." },
  { icon: "⚽", title: "Até 3 toques", text: `Se o seu botão tocar na bola antes de encostar num rival, você joga de novo, até ${MAX_TOUCHES} toques seguidos. Depois é a vez do outro.` },
  { icon: "🟨", title: "Falta", text: "Bateu num botão do rival antes da bola? A vez passa. Não tocar em nada também passa a vez." },
  { icon: "🧤", title: "O goleiro", text: "Ele se mexe sozinho, acompanhando a bola, antes de cada peteleco. Durante o lance fica parado: mire no canto que ele deixou aberto." },
  { icon: "🧱", title: "Tabela", text: "A bola e os botões batem na borda e voltam. Use isso pra passar por trás da defesa." },
  { icon: "🥅", title: "Gol", text: "A bola tem que passar inteira da linha. Quem levou o gol dá a saída. Gol contra vale pro outro." },
  { icon: "🏆", title: "Como acaba", text: `Vence quem chegar primeiro no número de gols combinado. Depois de ${TURN_LIMIT} vezes, quem estiver na frente vence; empatado, vem o gol de ouro por mais ${GOLDEN_TURNS} vezes, e aí é empate.` },
];
