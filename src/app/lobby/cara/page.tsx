"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ProfileHeader } from "@/components/lobby/ProfileHeader";
import { MatchHistory } from "@/components/lobby/MatchHistory";
import { CaraRulesList } from "@/components/cara/CaraRules";
import { DeckPreview } from "@/components/cara/CaraLobbyRoom";
import { DECK_IDS, DECK_LABEL, DeckId } from "@/lib/cara/catalog";

function generateRoomCode(length = 4) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < length; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
  return code;
}

export default function CaraLobby() {
  const router = useRouter();
  const [roomCode, setRoomCode] = useState("");

  // Online rooms don't need to be "created": the code is just the name of the room on the server.
  const createRoom = (deck: DeckId) => router.push(`/cara/${generateRoomCode()}?deck=${deck}`);

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    // A pasted code often brings spaces along: they are not part of any room name.
    const code = roomCode.replace(/\s+/g, "").toUpperCase();
    if (code.length >= 3) router.push(`/cara/${code}`);
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4 py-10">
      <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.5 }} className="w-full max-w-md space-y-6">
        <Link href="/lobby" className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition-colors hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Todos os jogos
        </Link>

        <div className="space-y-3 text-center">
          <h1 className="text-3xl font-black text-white">CARA A CARA</h1>
          <p className="text-sm text-zinc-400">Cada um tem um personagem secreto. Faça perguntas de sim ou não, vire quem não combina e chute antes do outro!</p>
          <ProfileHeader />
        </div>

        <Card className="border-zinc-800 bg-zinc-900">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-white">
              <Plus className="h-5 w-5 text-rose-400" /> Nova Sala
            </CardTitle>
            <CardDescription className="text-zinc-400">
              Escolha o baralho, crie a sala e mande o link pra quem vai jogar com você (2 jogadores; mais gente pode assistir). Cada rodada sorteia 30
              personagens do baralho.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2">
            {DECK_IDS.map((d) => (
              <button
                key={d}
                onClick={() => createRoom(d)}
                data-cara-create={d}
                aria-label={`Criar sala ${DECK_LABEL[d]}`}
                className="flex min-w-0 flex-col items-start gap-2 rounded-xl border-2 border-white/10 bg-black/30 p-2.5 text-left transition-colors hover:border-rose-400 hover:bg-rose-500/10"
              >
                <span className="flex w-full items-center justify-between gap-1 text-base font-black leading-tight text-white">
                  {DECK_LABEL[d]} <ArrowRight className="h-4 w-4 shrink-0" />
                </span>
                <DeckPreview deck={d} />
              </button>
            ))}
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
              <Label htmlFor="cara-code" className="text-zinc-300">
                Código da Sala
              </Label>
              <div className="flex gap-2">
                <Input
                  id="cara-code"
                  placeholder="Ex: XF8K"
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.replace(/\s+/g, "").toUpperCase())}
                  maxLength={6}
                  className="h-12 border-zinc-800 bg-zinc-950/50 font-mono text-lg uppercase tracking-widest text-white placeholder:text-zinc-600"
                  autoComplete="off"
                />
                <Button type="submit" className="h-12 w-12 bg-white text-black hover:bg-zinc-200" disabled={roomCode.length < 3}>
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
            <CaraRulesList />
          </CardContent>
        </Card>
      </motion.div>

      <MatchHistory game="cara" />
    </div>
  );
}
