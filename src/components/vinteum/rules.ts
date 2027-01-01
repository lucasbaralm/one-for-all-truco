import type { Rule } from "@/components/roomkit/Rules";

export const VINTEUM_RULES: readonly Rule[] = [
  { icon: "🪙", title: "Fichas de brincadeira", text: "Cada um começa com 100. Elas só existem dentro da partida: não custam nada, não viram dinheiro e a próxima partida começa do zero." },
  { icon: "🎯", title: "O objetivo", text: "Em cada rodada, chegue mais perto de 21 que a banca, sem passar. No fim das rodadas, vence quem tiver mais fichas." },
  { icon: "🔢", title: "Quanto vale cada carta", text: "De 2 a 10, o próprio número. J, Q e K valem 10. O ás vale 11, ou 1 quando o 11 faria estourar." },
  { icon: "👆", title: "Sua mão", text: "Todos jogam ao mesmo tempo. Mais uma: pede uma carta. Parar: fica com o que tem. Dobrar: com duas cartas, dobra a aposta e recebe só mais uma." },
  { icon: "🏠", title: "A banca", text: "Mostra uma carta, compra até chegar a 17 e para. Se ela estourar, ganha todo mundo que não estourou." },
  { icon: "⚖️", title: "O que você ganha", text: "Ganhou: o mesmo que apostou. 21 de cara (ás e uma carta de 10 logo no começo): 3 fichas pra cada 2 apostadas. Empate devolve a aposta." },
  { icon: "🫙", title: "Ficou sem fichas?", text: "Você assiste até o fim. A partida acaba antes se sobrar uma pessoa só com fichas." },
  { icon: "⏱️", title: "O tempo", text: "São 15 segundos pra apostar e 25 pra jogar. Quem não responde aposta o mínimo (5) ou para com o que tem." },
];
