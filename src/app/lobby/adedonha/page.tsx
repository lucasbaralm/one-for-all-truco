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
import { AdedonhaRulesList } from "@/components/adedonha/AdedonhaRules";
import { MAX_PLAYERS, MIN_PLAYERS } from "@/lib/adedonha/engine";

function generateRoomCode(length = 4) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < length; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
  return code;
}

export default function AdedonhaLobby() {
  const router = useRouter();
  const [roomCode, setRoomCode] = useState("");

  // Online rooms don't need to be "created": the code is just the room's name on the server.
  const handleCreateRoom = () => router.push(`/adedonha/${generateRoomCode()}`);

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (roomCode.trim().length >= 3) router.push(`/adedonha/${roomCode.toUpperCase()}`);
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4 py-10">
      <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.5 }} className="w-full max-w-md space-y-6">
        <Link href="/lobby" className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition-colors hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Todos os jogos
        </Link>

        <div className="space-y-3 text-center">
          <div>
            <h1 className="text-3xl font-black text-white">ADEDONHA</h1>
            <p className="text-sm font-black uppercase tracking-[0.3em] text-cyan-300">Stop</p>
          </div>
          <p className="text-sm text-zinc-400">Sorteia a letra, todo mundo preenche nome, animal, fruta… e quem terminar primeiro grita STOP. Resposta repetida vale metade!</p>
          <ProfileHeader />
        </div>

        <Card className="border-zinc-800 bg-zinc-900">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-white">
              <Plus className="h-5 w-5 text-cyan-400" /> Nova Sala
            </CardTitle>
            <CardDescription className="text-zinc-400">
              Crie uma sala (de {MIN_PLAYERS} a {MAX_PLAYERS} pessoas), escolha as categorias e mande o link pra galera.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={handleCreateRoom} className="h-12 w-full bg-cyan-600 text-lg font-bold text-white hover:bg-cyan-700">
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
              <Label htmlFor="adedonha-code" className="text-zinc-300">
                Código da Sala
              </Label>
              <div className="flex gap-2">
                <Input
                  id="adedonha-code"
                  placeholder="Ex: XF8K"
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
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
            <AdedonhaRulesList />
          </CardContent>
        </Card>
      </motion.div>

      <MatchHistory game="adedonha" />
    </div>
  );
}
