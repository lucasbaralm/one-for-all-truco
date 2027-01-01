import type { Rule } from "@/components/roomkit/Rules";

export const MINIGOLFE_RULES: readonly Rule[] = [
  { icon: "⛳", title: "Menos tacadas vence", text: "Todo mundo taca ao mesmo tempo no mesmo buraco. Quem somar menos tacadas no campo inteiro ganha." },
  { icon: "👆", title: "Puxe e solte", text: "Arraste pra trás, como um estilingue: a bola vai pro lado contrário. Quanto mais longe, mais forte. Pra desistir, volte ao começo antes de soltar." },
  { icon: "🕳️", title: "Devagar no buraco", text: "Bola rápida demais passa por cima. As bolas dos outros não atrapalham a sua." },
  { icon: "💦", title: "Água e areia", text: "Na água a bola volta pra onde estava e você perde uma tacada. A areia segura a bola, e as setas mostram pra onde a ladeira desce." },
  { icon: "🌀", title: "Cuidado com o que se mexe", text: "O cata-vento e as porteiras empurram a bola. Espere a hora certa de tacar." },
  { icon: "⏱️", title: "7 tacadas ou 90 segundos", text: "Quem não fechar o buraco nesse limite marca 8. No empate, vale quem ganhou mais buracos sozinho." },
];
