import type { Rule } from "@/components/roomkit/Rules";

export const RULES: readonly Rule[] = [
  { icon: "✏️", title: "Um desenha, o resto adivinha", text: "A cada vez uma pessoa escolhe uma de três palavras e desenha. Em cada volta, todo mundo desenha uma vez." },
  { icon: "🎚️", title: "Fácil, média ou difícil", text: "A palavra média vale 2 pontos a mais para quem acertar e para quem desenhar; a difícil, 5 a mais." },
  { icon: "💬", title: "Chute à vontade", text: "Escreva quantas vezes quiser. Acento e maiúscula não contam, e um errinho em palavra comprida passa. Se chegou perto, aparece “quase!”, só para você." },
  { icon: "⚡", title: "Quem acerta antes ganha mais", text: "10 pontos para o primeiro, depois 8, 7, 6 e 5. Assim que alguém acerta, os outros têm no máximo 25 segundos." },
  { icon: "🎨", title: "Desenhe para entenderem", text: "Quem desenha ganha até 10 pontos, conforme o tanto de gente que acertou. Escrever letras ou números não vale." },
  { icon: "💡", title: "Letras de ajuda", text: "Com o tempo, até três letras aparecem nos quadradinhos. Palavras bem curtas não ganham ajuda." },
];
