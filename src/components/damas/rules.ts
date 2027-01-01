import type { Rule } from "@/components/roomkit/Rules";

export const DAMAS_RULES: readonly Rule[] = [
  { icon: "🎯", title: "O objetivo", text: "Capture todas as peças do outro lado, ou deixe a outra pessoa sem nenhuma jogada. As claras começam, e as cores trocam a cada revanche." },
  { icon: "↗️", title: "A pedra", text: "Anda uma casa por vez, na diagonal e sempre pra frente. Na hora de capturar, vale pra frente e pra trás." },
  { icon: "💥", title: "Capturar é obrigatório", text: "Se dá pra capturar, tem que capturar. Pule a peça vizinha e pouse na casa vazia logo depois; se der pra seguir capturando, continue no mesmo lance." },
  { icon: "⚖️", title: "Lei da maioria", text: "Com mais de uma captura possível, vale a que leva mais peças. O jogo marca as peças que podem jogar. As capturadas só saem do tabuleiro no fim do lance." },
  { icon: "👑", title: "A dama", text: "A pedra que termina o lance na última linha vira dama. Ela anda quantas casas quiser na diagonal, captura de longe e escolhe onde pousar." },
  { icon: "🤝", title: "Empate", text: "A mesma posição três vezes, ou 20 lances de cada lado só com damas e sem captura." },
  { icon: "🖐️", title: "Como mexer", text: "Toque na peça e depois na casa, ou arraste. Numa captura de várias peças, vá pousando casa por casa (ou toque direto na última)." },
  { icon: "🚪", title: "Saiu no meio?", text: "Não há relógio: a partida espera. Mas depois de 1 minuto fora, quem ficou pode pedir a vitória." },
];
