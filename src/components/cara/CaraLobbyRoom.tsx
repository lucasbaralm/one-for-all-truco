"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bot, Check, Copy, Crown, Eye, LogOut, Play, UserX, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";
import { DECK_IDS, DeckId, SERIES, SeriesId, pokemonArtwork } from "@/lib/cara/catalog";
import { BEST_OF_CHOICES, GUESS_MODES, GuessMode, PLAYERS, winsNeeded } from "@/lib/cara/engine";
import { CaraRulesList } from "./CaraRules";
import type { CaraSession } from "./useCaraSession";

const YES_AGAIN_INFO: { on: boolean; label: string; text: string }[] = [
  { on: false, label: "Passa a vez", text: "Toda resposta passa a vez pro outro." },
  { on: true, label: "Pergunta de novo", text: "Quem ouviu Sim pergunta de novo (Não e Não sei passam a vez)." },
];

const GUESS_MODE_INFO: Record<GuessMode, { label: string; text: string }> = {
  single: { label: "Chute único", text: "Errou o chute, perdeu a rodada." },
  free: { label: "Chute livre", text: "Errou o chute, só passa a vez (e o personagem chutado é virado)." },
};

/** The two decks as big buttons: a peek at what comes in each. */
export function DeckPreview({ deck, compact = false }: { deck: DeckId; compact?: boolean }) {
  if (deck === "pokemon") {
    return (
      <span className="flex items-center gap-2">
        <span className="flex -space-x-3">
          {[25, 6, 94].map((dex) => (
            <span key={dex} className="grid h-11 w-11 place-items-center rounded-full border-2 border-white/80 bg-sky-100 shadow">
              {/* eslint-disable-next-line @next/next/no-img-element -- small pre-sized WebP from public/cara */}
              <img src={pokemonArtwork(dex)} alt="" className="h-9 w-9 object-contain" loading="lazy" />
            </span>
          ))}
        </span>
        {!compact && <span className="text-left text-xs text-zinc-400">1025 Pokémon, 30 sorteados por rodada</span>}
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-1">
      {(Object.keys(SERIES) as SeriesId[]).map((s) => (
        <span key={s} className="rounded-full px-2 py-0.5 text-[0.65rem] font-black text-white" style={{ background: SERIES[s].color }}>
          {SERIES[s].emoji} {SERIES[s].label}
        </span>
      ))}
    </span>
  );
}

const DECK_TITLE: Record<DeckId, string> = { pokemon: "Pokémon", anime: "Anime" };

export default function CaraLobbyRoom({ session, roomId, onExit }: { session: CaraSession; roomId: string; onExit: () => void }) {
  const { view, me } = session;
  const [copied, setCopied] = useState(false);
  if (!view) return null;

  const isHost = view.hostId === me;
  const seated = view.players.some((p) => p.id === me);
  const full = view.players.length >= PLAYERS;
  const canStart = view.players.length === PLAYERS;

  const copyLink = async () => {
    const url = `${window.location.origin}/cara/${roomId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copie o link da sala:", url);
    }
  };

  return (
    <div className="mx-auto min-h-0 w-full max-w-2xl flex-1 space-y-4 overflow-y-auto pb-6" data-cara-lobby="">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">Cara a Cara · sala</p>
          <h1 className="font-mono text-4xl font-black tracking-[0.25em] text-white">{roomId}</h1>
          <p className="text-sm text-zinc-400">
            {view.players.length}/{PLAYERS} jogadores. Mande o link pra quem vai jogar com você.
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <Button onClick={copyLink} variant="secondary" size="sm" className="gap-1.5 bg-black/50 text-white hover:bg-black/70">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={copied ? "ok" : "copy"} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }} className="flex items-center">
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </motion.span>
            </AnimatePresence>
            {copied ? "Copiado!" : "Copiar link"}
          </Button>
          <Button onClick={onExit} variant="ghost" size="sm" className="gap-1.5 text-zinc-400">
            <LogOut className="h-3.5 w-3.5" /> Sair
          </Button>
        </div>
      </div>

      {session.status === "reconnecting" && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-sm text-red-200">
          <WifiOff className="h-4 w-4" /> Reconectando à sala…
        </div>
      )}
      {!seated && (
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/50 p-3 text-sm text-zinc-300">
          <Eye className="h-4 w-4 shrink-0" />
          {full ? "A sala já tem 2 jogadores. Você está só assistindo." : "Entrando na sala…"}
        </div>
      )}

      <div className="space-y-2 rounded-2xl border border-white/10 bg-black/45 p-3">
        <div>
          <p className="font-bold text-white">Baralho</p>
          <p className="text-xs text-zinc-400">{isHost ? "Você, que é o host, escolhe." : "O host escolhe."}</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {DECK_IDS.map((d) => {
            const on = view.deck === d;
            return (
              <button
                key={d}
                disabled={!isHost}
                onClick={() => session.send({ type: "set_deck", deck: d })}
                aria-pressed={on}
                data-cara-deck={d}
                className={`flex flex-col items-start gap-2 rounded-xl border-2 p-3 text-left transition-colors disabled:cursor-default ${on ? "border-rose-400 bg-rose-500/15" : "border-white/10 bg-black/30 hover:border-white/30 disabled:hover:border-white/10"}`}
              >
                <span className="flex w-full items-center justify-between">
                  <span className="text-lg font-black text-white">{DECK_TITLE[d]}</span>
                  {on && <Check className="h-5 w-5 text-rose-300" />}
                </span>
                <DeckPreview deck={d} />
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/45 p-3">
        <div>
          <p className="font-bold text-white">Partida</p>
          <p className="text-xs text-zinc-400">Melhor de {view.bestOf}: vence quem levar {winsNeeded(view.bestOf)} {winsNeeded(view.bestOf) === 1 ? "rodada" : "rodadas"}.</p>
        </div>
        <div className="inline-flex rounded-lg bg-black/40 p-0.5">
          {BEST_OF_CHOICES.map((n) => (
            <button
              key={n}
              disabled={!isHost}
              onClick={() => session.send({ type: "set_best_of", bestOf: n })}
              data-cara-bestof={n}
              aria-pressed={view.bestOf === n}
              aria-label={`Melhor de ${n}`}
              className={`h-8 rounded-md px-2.5 text-sm font-bold transition-colors disabled:cursor-default ${view.bestOf === n ? "bg-white text-black" : "text-zinc-400 hover:text-white disabled:hover:text-zinc-400"}`}
            >
              Melhor de {n}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/45 p-3">
        <div className="min-w-0">
          <p className="font-bold text-white">Chute</p>
          <p className="text-xs text-zinc-400">{GUESS_MODE_INFO[view.guessMode].text}</p>
        </div>
        <div className="inline-flex rounded-lg bg-black/40 p-0.5">
          {GUESS_MODES.map((m) => (
            <button
              key={m}
              disabled={!isHost}
              onClick={() => session.send({ type: "set_guess_mode", guessMode: m })}
              data-cara-guessmode={m}
              aria-pressed={view.guessMode === m}
              className={`h-8 rounded-md px-2.5 text-sm font-bold transition-colors disabled:cursor-default ${view.guessMode === m ? "bg-white text-black" : "text-zinc-400 hover:text-white disabled:hover:text-zinc-400"}`}
            >
              {GUESS_MODE_INFO[m].label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/45 p-3">
        <div className="min-w-0">
          <p className="font-bold text-white">Depois de um Sim</p>
          <p className="text-xs text-zinc-400">{YES_AGAIN_INFO.find((o) => o.on === view.yesAgain)?.text}</p>
        </div>
        <div className="inline-flex rounded-lg bg-black/40 p-0.5">
          {YES_AGAIN_INFO.map((o) => (
            <button
              key={o.label}
              disabled={!isHost}
              onClick={() => session.send({ type: "set_yes_again", yesAgain: o.on })}
              data-cara-yesagain={String(o.on)}
              aria-pressed={view.yesAgain === o.on}
              className={`h-8 rounded-md px-2.5 text-sm font-bold transition-colors disabled:cursor-default ${view.yesAgain === o.on ? "bg-white text-black" : "text-zinc-400 hover:text-white disabled:hover:text-zinc-400"}`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <AnimatePresence initial={false}>
          {view.players.map((p) => (
            <motion.div
              key={p.id}
              layout
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 16 }}
              className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/45 p-3"
            >
              <div className="relative">
                {p.bot ? (
                  <div className="grid h-11 w-11 place-items-center rounded-full bg-sky-700 text-white">
                    <Bot className="h-6 w-6" />
                  </div>
                ) : (
                  <PlayerAvatar avatarUrl={p.avatarUrl} name={p.name} className="h-11 w-11" />
                )}
                <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-zinc-900 ${p.connected ? "bg-emerald-400" : "bg-zinc-500"}`} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 font-bold text-white">
                  <span className="truncate">{p.name}</span>
                  {p.id === me && <span className="text-xs font-semibold text-zinc-400">(você)</span>}
                  {p.id === view.hostId && <Crown className="h-4 w-4 shrink-0 text-yellow-400" />}
                </p>
                <p className="text-xs text-zinc-400">{p.bot ? "Pergunta, responde e chuta ao acaso" : p.connected ? "Pronto" : "Reconectando…"}</p>
              </div>
              {isHost && p.id !== me && (
                <button
                  onClick={() => session.send({ type: "kick", playerId: p.id })}
                  aria-label={p.bot ? "Tirar o robô" : "Expulsar jogador"}
                  title={p.bot ? "Tirar o robô" : "Expulsar jogador"}
                  data-cara-kick={p.id}
                  className="shrink-0 rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-red-400"
                >
                  <UserX className="h-4 w-4" />
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
        {!full && <p className="px-1 text-xs text-zinc-500">Falta 1 jogador. Manda o link!</p>}
        {!full && isHost && (
          <button
            onClick={() => session.send({ type: "add_bot" })}
            data-cara-add-bot=""
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-sky-400/50 bg-sky-500/10 px-3 py-2.5 text-sm font-bold text-sky-200 hover:bg-sky-500/20"
          >
            <Bot className="h-4 w-4" /> Testar contra o robô
            <span className="font-semibold text-sky-300/70">(responde ao acaso)</span>
          </button>
        )}
      </div>

      {isHost ? (
        <Button
          onClick={() => session.send({ type: "start" })}
          disabled={!canStart}
          data-cara-start=""
          className="h-14 w-full rounded-xl bg-rose-600 text-xl font-bold text-white hover:bg-rose-700"
        >
          {canStart ? (
            <span className="flex items-center gap-2">
              <Play className="h-5 w-5 fill-current" /> Iniciar partida
            </span>
          ) : (
            "Esperando o segundo jogador"
          )}
        </Button>
      ) : (
        seated && <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-5 text-center text-zinc-400">Aguardando o host iniciar a partida…</div>
      )}

      <details className="rounded-xl border border-white/10 bg-black/40 p-4">
        <summary className="cursor-pointer select-none font-bold text-white">Como jogar</summary>
        <div className="mt-3">
          <CaraRulesList />
        </div>
      </details>
    </div>
  );
}
