"use client";

import { X } from "lucide-react";
import { motion } from "framer-motion";

const RULES: { icon: string; title: string; text: string }[] = [
  { icon: "🀄", title: "As pedras", text: "28 pedras, do branco (0) à sena (6). Cada um recebe 7. Com 4 jogadores são duplas fixas, parceiro na frente, e não sobra nada pra comprar. Com 2 ou 3, cada um por si e o resto fica no dorme." },
  { icon: "▶️", title: "Quem começa", text: "Na primeira mão, quem tem a carroça de sena (6|6) começa com ela. Com 2 ou 3, se ela dormir, começa a maior carroça; sem carroça na mesa, a pedra mais pesada. Nas outras mãos, quem ganhou a anterior começa com qualquer pedra." },
  { icon: "🎯", title: "Jogando", text: "Encaixe uma pedra numa das duas pontas. Se ela serve nas duas, você escolhe a ponta. Carroça entra atravessada." },
  { icon: "✋", title: "Sem pedra que sirva", text: "Com 2 ou 3, compre do dorme até achar uma (o botão Comprar). Dorme vazio, ou com 4 jogadores: você passa, e o jogo passa sozinho por você." },
  { icon: "🏁", title: "Batida", text: "Quem joga a última pedra bate. Simples vale 1 ponto, de carroça 2, lá-e-lô 3 (a última pedra serve nas duas pontas) e cruzada 4 (uma carroça que serve nas duas pontas). Com duplas, os pontos são da dupla." },
  { icon: "🔒", title: "Trancou", text: "Ninguém consegue jogar e o dorme acabou: somam-se os pontos das pedras na mão (da dupla, com 4). A menor soma leva 1 ponto. Empate: ninguém pontua e começa quem jogou a última pedra." },
  { icon: "🏆", title: "A partida", text: "Vai até 3, 6 ou 10 pontos (o host escolhe)." },
  { icon: "🤖", title: "Bots", text: "O fácil joga qualquer pedra. O médio se livra das pesadas e das carroças cedo. O difícil lembra quem passou em qual número, joga pro parceiro, tranca os adversários e prepara a batida que vale mais." },
];

export function DominoRulesList() {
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

export function DominoRulesDialog({ onClose }: { onClose: () => void }) {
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
          <h2 className="text-xl font-black text-white">Como jogar Dominó</h2>
          <button onClick={onClose} aria-label="Fechar" className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>
        <DominoRulesList />
      </motion.div>
    </motion.div>
  );
}
