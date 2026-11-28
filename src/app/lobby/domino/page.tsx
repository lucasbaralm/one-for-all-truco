"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Bot, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ProfileHeader } from "@/components/lobby/ProfileHeader";
import { MatchHistory } from "@/components/lobby/MatchHistory";
import { DominoRulesList } from "@/components/domino/DominoRules";
import { BotLevel, DEFAULT_TARGET, TARGET_OPTIONS } from "@/lib/domino/engine";
import { BOT_LEVEL_LABEL } from "@/lib/domino/labels";
import { MAX_BOTS } from "@/lib/domino/setup";

const LEVELS: BotLevel[] = ["easy", "medium", "hard"];
const LEVEL_HINT: Record<BotLevel, string> = {
  easy: "Joga qualquer pedra que encaixa",
  medium: "Se livra cedo das pedras pesadas e das carroças",
  hard: "Lembra quem passou, joga pro parceiro, tranca você e prepara a batida que vale mais",
};
/** What each number of bots means at the table. */
const BOTS_HINT: Record<number, string> = {
  1: "Você contra 1 bot, com dorme",
  2: "Três na mesa, cada um por si, com dorme",
  3: "Duplas: você e um bot parceiro contra 2 bots",
};

function generateRoomCode(length = 4) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < length; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
  return code;
}

const pick = (active: boolean) => (active ? "border-white bg-white text-black" : "border-zinc-700 bg-black/30 text-zinc-300 hover:border-zinc-500");

export default function DominoLobby() {
  const router = useRouter();
  const [roomCode, setRoomCode] = useState("");
  const [bots, setBots] = useState(3);
  const [level, setLevel] = useState<BotLevel>("medium");
  const [target, setTarget] = useState(DEFAULT_TARGET);

  // Online rooms do not need to be "created": the code is just the room's name on the server.
  const handleCreateRoom = () => router.push(`/domino/${generateRoomCode()}`);

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (roomCode.trim().length >= 3) router.push(`/domino/${roomCode.toUpperCase()}`);
  };

  // "Vs bots" is a server room too: a 6 letter code so it does not bump into a friends' room,
  // and the room itself sets the match up from the parameters. Reloading resumes it.
  const handlePlayBots = () => router.push(`/domino/${generateRoomCode(6)}?bots=${bots}&level=${level}&target=${target}`);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4 py-10">
      <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.5 }} className="w-full max-w-md space-y-6">
        <Link href="/lobby" className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition-colors hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Todos os jogos
        </Link>

        <div className="space-y-3 text-center">
          <h1 className="text-3xl font-black text-white">Dominó</h1>
          <p className="text-sm text-zinc-400">Encaixe as pedras nas pontas e bata primeiro. De carroça, lá-e-lô ou cruzada vale mais!</p>
          <ProfileHeader />
        </div>

        <Card className="border-zinc-800 bg-zinc-900">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-white">
              <Bot className="h-5 w-5 text-emerald-500" /> Contra Bots
            </CardTitle>
            <CardDescription className="text-zinc-400">Jogue agora, sozinho: o servidor joga pelos bots.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label className="text-zinc-300">Quantos bots?</Label>
              <div className="grid grid-cols-3 gap-2">
                {Array.from({ length: MAX_BOTS }, (_, i) => i + 1).map((n) => (
                  <button key={n} onClick={() => setBots(n)} data-bots={n} className={`h-11 rounded-xl border text-lg font-black transition-all ${pick(bots === n)}`}>
                    {n}
                  </button>
                ))}
              </div>
              <p className="text-xs text-zinc-500">{BOTS_HINT[bots]}</p>
            </div>

            <div className="space-y-2">
              <Label className="text-zinc-300">Dificuldade</Label>
              <div className="grid grid-cols-3 gap-2">
                {LEVELS.map((l) => (
                  <button key={l} onClick={() => setLevel(l)} data-level={l} className={`h-11 rounded-xl border text-sm font-bold transition-all ${pick(level === l)}`}>
                    {BOT_LEVEL_LABEL[l]}
                  </button>
                ))}
              </div>
              <p className="text-xs text-zinc-500">{LEVEL_HINT[level]}</p>
            </div>

            <div className="space-y-2">
              <Label className="text-zinc-300">A partida vai até</Label>
              <div className="grid grid-cols-3 gap-2">
                {TARGET_OPTIONS.map((t) => (
                  <button key={t} onClick={() => setTarget(t)} data-target={t} data-on={target === t ? "true" : "false"} className={`h-11 rounded-xl border text-sm font-bold transition-all ${pick(target === t)}`}>
                    {t} pontos
                  </button>
                ))}
              </div>
            </div>

            <Button onClick={handlePlayBots} className="h-12 w-full bg-emerald-600 text-lg font-bold text-white hover:bg-emerald-700">
              Jogar contra {bots} {bots === 1 ? "bot" : "bots"}
            </Button>
          </CardContent>
        </Card>

        <div className="flex items-center gap-4 py-1">
          <div className="h-px flex-1 bg-zinc-800" />
          <span className="text-sm font-medium uppercase text-zinc-500">com amigos</span>
          <div className="h-px flex-1 bg-zinc-800" />
        </div>

        <Card className="border-zinc-800 bg-zinc-900">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-white">
              <Plus className="h-5 w-5 text-amber-400" /> Nova Sala
            </CardTitle>
            <CardDescription className="text-zinc-400">Crie uma sala (2 a 4 jogadores, com 4 é jogo de duplas), mande o link e, se faltar gente, complete com bots.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={handleCreateRoom} className="h-12 w-full bg-amber-600 text-lg font-bold text-white hover:bg-amber-700">
              Criar Sala
            </Button>
          </CardContent>
        </Card>

        <Card className="border-zinc-800 bg-zinc-900">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-white">
              <Users className="h-5 w-5 text-blue-500" /> Entrar em Sala
            </CardTitle>
            <CardDescription className="text-zinc-400">Já tem um código? Digite abaixo para jogar.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleJoinRoom} className="space-y-2">
              <Label htmlFor="domino-code" className="text-zinc-300">
                Código da Sala
              </Label>
              <div className="flex gap-2">
                <Input
                  id="domino-code"
                  placeholder="Ex: XF8K"
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                  maxLength={6}
                  className="h-12 border-zinc-800 bg-zinc-950/50 font-mono text-lg uppercase tracking-widest text-white placeholder:text-zinc-600"
                  autoComplete="off"
                />
                <Button type="submit" className="h-12 w-12 bg-white text-black hover:bg-zinc-200" disabled={roomCode.length < 3} aria-label="Entrar na sala">
                  <ArrowRight className="h-5 w-5" />
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="border-zinc-800 bg-zinc-900">
          <CardHeader>
            <CardTitle className="text-white">Como jogar</CardTitle>
          </CardHeader>
          <CardContent>
            <DominoRulesList />
          </CardContent>
        </Card>
      </motion.div>

      <MatchHistory game="domino" />
    </div>
  );
}
