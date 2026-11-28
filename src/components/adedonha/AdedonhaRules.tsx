"use client";

import { X } from "lucide-react";
import { motion } from "framer-motion";

const RULES: { icon: string; title: string; text: string }[] = [
  { icon: "🎲", title: "A letra", text: "A cada rodada o jogo sorteia uma letra que ainda não saiu na partida. K, W, X e Y só entram se o host ligar as letras difíceis." },
  { icon: "✍️", title: "Escrever", text: "Todo mundo preenche ao mesmo tempo uma resposta por categoria começando com a letra (acento não conta: Évora vale pra E). Ninguém vê o que você escreveu até a conferência." },
  { icon: "🛑", title: "STOP!", text: "Preencheu TUDO? Grite STOP e a rodada acaba pra todo mundo. Se ninguém gritar, acaba quando o tempo esgota. Gritar STOP não dá ponto extra." },
  { icon: "📋", title: "Conferência", text: "Todas as respostas aparecem. Em branco ou com outra letra não vale. Ache que a resposta de alguém não vale? Marque \"não vale\": ela é anulada quando mais da metade dos outros jogadores marcar (empate continua valendo)." },
  { icon: "⭐", title: "Pontos", text: "Resposta que só você deu vale 10. Resposta que alguém repetiu vale 5 pra cada um (maiúscula, acento e pontuação não mudam nada). Inválida, anulada ou em branco vale 0." },
  { icon: "✅", title: "Pronto", text: "Conferiu? Aperte Pronto. A conferência acaba quando todo mundo conectado estiver pronto, quando o tempo dela acabar (90 segundos) ou quando o host encerrar." },
  { icon: "🏆", title: "Fim da partida", text: "Depois da última rodada (3, 5, 8 ou 10, o host escolhe), vence quem somar mais pontos. Empate divide a posição." },
];

export function AdedonhaRulesList() {
  return (
    <ul className="space-y-3">
      {RULES.map((r) => (
        <li key={r.title} className="flex gap-3">
          <span className="text-2xl leading-none">{r.icon}</span>
          <div>
            <p className="font-bold text-white">{r.title}</p>
            <p className="text-sm text-zinc-400">{r.text}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function AdedonhaRulesDialog({ onClose }: { onClose: () => void }) {
  return (
    <motion.div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-5 shadow-2xl"
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-black text-white">Como jogar Adedonha (Stop)</h2>
          <button onClick={onClose} aria-label="Fechar" className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>
        <AdedonhaRulesList />
      </motion.div>
    </motion.div>
  );
}
