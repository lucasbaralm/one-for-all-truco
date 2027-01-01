import type { Rule } from "@/components/roomkit/Rules";

export const MINAS_RULES: readonly Rule[] = [
  { icon: "🏁", title: "A corrida", text: "Todo mundo limpa o MESMO campo, cada um na sua cópia, ao mesmo tempo. Quem abrir todas as casas sem mina primeiro vence." },
  { icon: "🔢", title: "Os números", text: "O número diz quantas minas existem nas 8 casas em volta. Casa vazia não tem nenhuma e abre a vizinhança sozinha." },
  { icon: "🌱", title: "O começo", text: "O meio do campo já vem aberto e é igual pra todos: ninguém começa no chute." },
  { icon: "🚩", title: "Bandeiras", text: "Marque onde acha que tem mina: botão direito do mouse, tecla F, ou segure o dedo na casa (no celular também dá pra trocar de Cavar pra Bandeira). Casa com bandeira não abre sem querer." },
  { icon: "⛏️", title: "Atalho", text: "Clique num número que já tem todas as bandeiras em volta: ele abre as outras casas de uma vez. Se uma bandeira estiver errada, explode." },
  { icon: "💥", title: "Pisou na mina?", text: "Você não sai do jogo, mas fica preso por 5 segundos, sem mexer em nada. Os outros continuam." },
  { icon: "🤖", title: "Bots", text: "Cada nível cava num ritmo: o fácil é lento e tropeça mais, o difícil quase não para." },
];
