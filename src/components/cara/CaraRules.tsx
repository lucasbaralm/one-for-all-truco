"use client";

import { X } from "lucide-react";
import { motion } from "framer-motion";

const RULES: { icon: string; title: string; text: string }[] = [
  { icon: "🃏", title: "O tabuleiro", text: "A cada rodada saem 30 personagens sorteados do baralho escolhido (Pokémon: qualquer um dos 1025; Anime: Arcane, Chainsaw Man, X-Men '97, Frieren, Aranhaverso, Fionna e Cake e JoJo; ou um baralho só de JoJo, Hora de Aventura, Arcane ou X-Men, onde o selo da carta diz a parte, a cidade ou o lado). Os dois jogadores veem o MESMO tabuleiro." },
  { icon: "🤫", title: "Seu personagem", text: "Cada um recebe um personagem secreto do tabuleiro, diferente do outro. O objetivo é descobrir o do adversário antes que ele descubra o seu." },
  { icon: "❓", title: "Perguntar", text: "Na sua vez, escreva uma pergunta de sim ou não (\"É do tipo Fogo?\", \"Usa óculos?\"). O outro responde Sim, Não ou Não sei, e aí a vez passa pra ele." },
  { icon: "🔁", title: "Sim, pergunta de novo", text: "Variação que o host liga na sala (\"Depois de um Sim\"): quem ouvir Sim continua com a vez e pode perguntar de novo ou chutar. Não e Não sei passam a vez como sempre." },
  { icon: "🎙️", title: "Ou pergunte por voz", text: "Jogando numa chamada ou lado a lado? Pode perguntar falando, sem digitar. Depois da resposta, quem respondeu toca em \"Respondi, minha vez\" (ou quem perguntou toca em \"Perguntei por voz\") e a vez passa." },
  { icon: "👇", title: "Virar as cartas", text: "Clique num personagem pra virá-lo pra baixo quando ele não combinar mais com as respostas (e clique de novo pra desvirar). Pode virar a qualquer hora da rodada. O outro só vê quantas cartas você ainda tem de pé, nunca quais." },
  { icon: "🎯", title: "Chutar", text: "Na sua vez, em vez de perguntar, você pode chutar quem é o personagem do outro. Acertou, leva a rodada. Errou: no chute único (o clássico) a rodada vai pro adversário; no chute livre só passa a vez, e o personagem chutado é virado no seu tabuleiro. O host escolhe na sala." },
  { icon: "🏆", title: "Partida", text: "Melhor de 1, 3 ou 5 rodadas (o host escolhe). Quem começa perguntando se alterna a cada rodada." },
  { icon: "🤖", title: "Robô de teste", text: "Sozinho na sala? O host pode chamar o robô pra testar o jogo. Ele pergunta, responde e chuta ao acaso, então não dá pra confiar nas respostas dele. Partidas contra o robô não entram no histórico." },
  { icon: "📡", title: "Se alguém cair", text: "A partida espera a pessoa voltar. Se ela ficar fora por 1 minuto, quem ficou pode encerrar e levar a vitória por W.O." },
];

export function CaraRulesList() {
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

export function CaraRulesDialog({ onClose }: { onClose: () => void }) {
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
          <h2 className="text-xl font-black text-white">Como jogar Cara a Cara</h2>
          <button onClick={onClose} aria-label="Fechar" className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>
        <CaraRulesList />
      </motion.div>
    </motion.div>
  );
}
