"use client";

import { type ReactNode, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Bot, Plus, Users } from "lucide-react";
import { MatchHistory } from "@/components/lobby/MatchHistory";
import { ProfileHeader } from "@/components/lobby/ProfileHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GAMES, type Game, randomRoomCode, seatsLabel } from "@/lib/games";
import { BOT_LEVELS, BOT_LEVEL_LABEL, type BotLevel } from "@/lib/roomkit/seats";
import { type Rule, RulesList } from "./Rules";

// The page of a game (/lobby/<game>): against bots, create a room, join by code, rules and the last matches.

interface GameLobbyPageProps {
  game: Game;
  blurb: string;
  rules: readonly Rule[];
  /** Absent = a game with no bots. */
  bots?: {
    /** How many can be chosen (a single one hides the question). */
    counts: readonly number[];
    initial: number;
    hints: Record<BotLevel, string>;
    /** The game's own choices and what they add to the URL ("&deck=bichos"). */
    extra?: ReactNode;
    query?: string;
  };
}

const pick = (active: boolean) => (active ? "border-white bg-white text-black" : "border-zinc-700 bg-black/30 text-zinc-300 hover:border-zinc-500");

export function GameLobbyPage({ game, blurb, rules, bots }: GameLobbyPageProps) {
  const router = useRouter();
  const { label, route, accent } = GAMES[game];
  const [roomCode, setRoomCode] = useState("");
  const [count, setCount] = useState(bots?.initial ?? 1);
  const [level, setLevel] = useState<BotLevel>("medium");
  const code = roomCode.trim();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4 py-10" data-kit-page={game}>
      <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.5 }} className="w-full max-w-md space-y-6">
        <Link href="/lobby" className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition-colors hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Todos os jogos
        </Link>

        <div className="space-y-3 text-center">
          <h1 className="text-3xl font-black uppercase text-white">{label}</h1>
          <p className="text-sm text-zinc-400">{blurb}</p>
          <ProfileHeader />
        </div>

        {bots && (
          <Card className="border-zinc-800 bg-zinc-900">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-white">
                <Bot className="h-5 w-5 text-emerald-500" /> Contra Bots
              </CardTitle>
              <CardDescription className="text-zinc-400">Jogue agora, sozinho: o servidor joga pelos bots.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {bots.counts.length > 1 && (
                <div className="space-y-2">
                  <Label className="text-zinc-300">Quantos bots?</Label>
                  <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${bots.counts.length}, minmax(0, 1fr))` }}>
                    {bots.counts.map((n) => (
                      <button key={n} onClick={() => setCount(n)} aria-pressed={count === n} className={`h-11 rounded-xl border text-lg font-black transition-all ${pick(count === n)}`}>
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="space-y-2">
                <Label className="text-zinc-300">Dificuldade</Label>
                <div className="grid grid-cols-3 gap-2">
                  {BOT_LEVELS.map((l) => (
                    <button key={l} onClick={() => setLevel(l)} aria-pressed={level === l} className={`h-11 rounded-xl border text-sm font-bold transition-all ${pick(level === l)}`}>
                      {BOT_LEVEL_LABEL[l]}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-zinc-500">{bots.hints[level]}</p>
              </div>
              {bots.extra}
              {/* Also a room on the server: a 6-letter code so it doesn't collide with a room of friends. */}
              <Button onClick={() => router.push(`/${route}/${randomRoomCode(6)}?bots=${count}&level=${level}${bots.query ?? ""}`)} className="h-12 w-full bg-emerald-600 text-lg font-bold text-white hover:bg-emerald-700" data-kit-playbots="">
                Jogar contra {count} {count === 1 ? "bot" : "bots"}
              </Button>
            </CardContent>
          </Card>
        )}

        {bots && (
          <div className="flex items-center gap-4 py-1">
            <div className="h-px flex-1 bg-zinc-800" />
            <span className="text-sm font-medium uppercase text-zinc-500">com amigos</span>
            <div className="h-px flex-1 bg-zinc-800" />
          </div>
        )}

        <Card className="border-zinc-800 bg-zinc-900">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-white">
              <Plus className="h-5 w-5" style={{ color: accent }} /> Nova Sala
            </CardTitle>
            <CardDescription className="text-zinc-400">
              Crie uma sala ({seatsLabel(game)}) e mande o link{bots ? ". Se faltar gente, complete com bots" : ""}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {/* Rooms don't need to be "created": the code is just the name of the room on the server. */}
            <Button onClick={() => router.push(`/${route}/${randomRoomCode()}`)} className="h-12 w-full text-lg font-bold text-white hover:brightness-110" style={{ background: accent }} data-kit-create="">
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
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (code.length >= 3) router.push(`/${route}/${encodeURIComponent(code)}`);
              }}
            >
              <Label htmlFor="room-code" className="text-zinc-300">Código da Sala</Label>
              <div className="flex gap-2">
                <Input
                  id="room-code"
                  placeholder="Ex: XFKB"
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                  maxLength={6}
                  className="h-12 border-zinc-800 bg-zinc-950/50 font-mono text-lg uppercase tracking-widest text-white placeholder:text-zinc-600"
                  autoComplete="off"
                />
                <Button type="submit" aria-label="Entrar" className="h-12 w-12 bg-white text-black hover:bg-zinc-200" disabled={code.length < 3}>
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
            <RulesList rules={rules} />
          </CardContent>
        </Card>
      </motion.div>

      <MatchHistory game={game} />
    </div>
  );
}
