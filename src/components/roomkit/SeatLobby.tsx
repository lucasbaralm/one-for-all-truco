"use client";

import { type ReactNode, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bot, Check, Copy, Crown, Eye, LogOut, Play, Plus, UserX, WifiOff, X } from "lucide-react";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";
import { ChangeGameButton } from "@/components/rooms/RoomSwitch";
import { Button } from "@/components/ui/button";
import { GAMES, type Game, seatsLabel } from "@/lib/games";
import { BOT_LEVELS, BOT_LEVEL_LABEL, type BotLevel } from "@/lib/roomkit/seats";
import { type Rule, RulesList } from "./Rules";
import type { KitView, SeatSession } from "./useSeatSession";

// The waiting room of the newer games: people, bots, the game's own settings and the start button. Wide screens have the
// people on one side and the rest on the other; the start button never leaves the screen, however long the lists get.

/** A row of choices ("8 pares", "12 pares"...). Without `onChange` it only shows the current one (whoever is not the host). */
export function Choice<T extends string | number>({ label, options, value, onChange, hint }: { label: string; options: readonly { value: T; label: string }[]; value: T; onChange?: (value: T) => void; hint?: string }) {
  return (
    <div className="space-y-1.5" data-choice={label}>
      <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {options
          .filter((o) => onChange || o.value === value)
          .map((o) => (
            <button
              key={o.value}
              type="button"
              disabled={!onChange}
              onClick={() => onChange?.(o.value)}
              aria-pressed={o.value === value}
              data-option={o.value}
              className={`min-h-9 rounded-xl border px-3 py-1 text-sm font-bold transition-colors ${o.value === value ? "border-white bg-white text-black" : "border-zinc-700 bg-black/30 text-zinc-300 hover:border-zinc-500"}`}
            >
              {o.label}
            </button>
          ))}
      </div>
      {hint && <p className="text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}

function LevelPicker({ value, onChange, small }: { value: BotLevel; onChange: (l: BotLevel) => void; small?: boolean }) {
  return (
    <div className="inline-flex rounded-lg bg-black/40 p-0.5">
      {BOT_LEVELS.map((l) => (
        <button
          key={l}
          onClick={() => onChange(l)}
          className={`rounded-md font-bold transition-colors ${small ? "px-1.5 py-0.5 text-[0.65rem]" : "px-3 py-1 text-xs"} ${value === l ? "bg-white text-black" : "text-zinc-400 hover:text-white"}`}
        >
          {BOT_LEVEL_LABEL[l]}
        </button>
      ))}
    </div>
  );
}

interface SeatLobbyProps<V extends KitView, M> {
  game: Game;
  session: SeatSession<V, M>;
  roomId: string;
  onExit: () => void;
  rules: readonly Rule[];
  /** false = a game with no bots. */
  bots?: boolean;
  /** The game's own settings (use <Choice>; without onChange for whoever is not the host). */
  settings?: (isHost: boolean) => ReactNode;
}

export function SeatLobby<V extends KitView, M>({ game, session, roomId, onExit, rules, bots = true, settings }: SeatLobbyProps<V, M>) {
  const { view, me } = session;
  const [newBotLevel, setNewBotLevel] = useState<BotLevel>("medium");
  const [copied, setCopied] = useState(false);
  if (!view) return null;

  const info = GAMES[game];
  const max = info.max ?? Infinity;
  const isHost = view.hostId === me;
  const seated = view.players.some((p) => p.id === me);
  const canStart = view.players.length >= info.min;
  const full = view.players.length >= max;

  const copyLink = async () => {
    const url = `${window.location.origin}/${info.route}/${roomId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copie o link da sala:", url);
    }
  };

  return (
    <div className="mx-auto min-h-0 w-full max-w-2xl flex-1 space-y-4 overflow-y-auto pb-6 lg:max-w-5xl" data-kit-lobby={game}>
      {/* narrow screens: the theme button of the site floats on this corner */}
      <div className="flex items-start justify-between gap-3 max-md:pr-11">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">{info.label} · sala</p>
          <h1 className="font-mono text-4xl font-black tracking-[0.25em] text-white max-sm:text-3xl max-sm:tracking-[0.15em]">{roomId}</h1>
          <p className="text-sm text-zinc-400">
            {view.players.length}/{info.max} na sala. {view.players.length >= info.max! ? "A sala está cheia." : `Chame os amigos${bots ? " ou complete com bots" : ""}.`}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <Button onClick={copyLink} variant="secondary" size="sm" className="gap-1.5 bg-black/50 text-white hover:bg-black/70">
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copiado!" : "Copiar link"}
          </Button>
          <ChangeGameButton variant="lobby" />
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
          {full ? `A sala está cheia (${seatsLabel(game)}). Você está só assistindo.` : "Entrando na sala…"}
        </div>
      )}

      {/* `contents` on narrow screens: the start button can only stick inside its parent box, so that has to be the whole list */}
      <div className="space-y-4 max-lg:contents lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
        <div className={`space-y-2 ${view.players.length > 5 ? "lg:grid lg:grid-cols-2 lg:content-start lg:gap-2 lg:space-y-0" : ""}`}>
          <AnimatePresence initial={false}>
            {view.players.map((p) => (
              <motion.div
                key={p.id}
                layout
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 16 }}
                className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/45 p-3"
                data-seat={p.id}
              >
                {p.bot ? (
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500 text-emerald-950">
                    <Bot className="h-6 w-6" />
                  </div>
                ) : (
                  <div className="relative">
                    <PlayerAvatar avatarUrl={p.avatarUrl} name={p.name} className="h-11 w-11" />
                    <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-zinc-900 ${p.connected ? "bg-emerald-400" : "bg-zinc-500"}`} />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-bold text-white">
                    <span className="truncate">{p.name}</span>
                    {p.id === me && <span className="text-xs font-semibold text-zinc-400">(você)</span>}
                    {p.id === view.hostId && <Crown className="h-4 w-4 shrink-0 text-yellow-400" />}
                  </p>
                  {p.bot ? (
                    isHost ? (
                      <div className="mt-1">
                        <LevelPicker small value={p.bot} onChange={(level) => session.send({ type: "set_bot_level", botId: p.id, level })} />
                      </div>
                    ) : (
                      <p className="text-xs text-zinc-400">Bot {BOT_LEVEL_LABEL[p.bot]}</p>
                    )
                  ) : (
                    <p className="text-xs text-zinc-400">{p.connected ? "Na sala" : "Reconectando…"}</p>
                  )}
                </div>
                {isHost && p.id !== me && (
                  <button
                    onClick={() => session.send(p.bot ? { type: "remove_bot", botId: p.id } : { type: "kick", playerId: p.id })}
                    aria-label={p.bot ? "Remover bot" : "Expulsar jogador"}
                    title={p.bot ? "Remover bot" : "Expulsar jogador"}
                    className="shrink-0 rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-red-400"
                  >
                    {p.bot ? <X className="h-4 w-4" /> : <UserX className="h-4 w-4" />}
                  </button>
                )}
              </motion.div>
            ))}
          </AnimatePresence>

          {isHost && bots && !full && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed border-white/15 bg-black/30 p-3 lg:col-span-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => session.send({ type: "add_bot", level: newBotLevel })} className="gap-1" data-kit-addbot="">
                  <Plus className="h-3.5 w-3.5" /> Adicionar bot
                </Button>
                <LevelPicker value={newBotLevel} onChange={setNewBotLevel} />
              </div>
              <span className="text-xs text-zinc-500">{max - view.players.length === 1 ? "1 vaga" : `${max - view.players.length} vagas`}</span>
            </div>
          )}
        </div>

        <div className="space-y-4 max-lg:contents">
          {settings && <div className="space-y-4 rounded-2xl border border-white/10 bg-black/45 p-4">{settings(isHost)}</div>}

          {isHost ? (
            <div className="sticky bottom-0 z-10 rounded-xl bg-zinc-950/85 shadow-lg shadow-black/50">
              <Button
                onClick={() => session.send({ type: "start" })}
                disabled={!canStart}
                className="h-14 w-full rounded-xl text-xl font-bold text-white hover:brightness-110 disabled:border-zinc-700 disabled:bg-zinc-800 disabled:text-zinc-300 disabled:opacity-100"
                style={{ background: canStart ? info.accent : undefined }}
                data-kit-start=""
              >
                {canStart ? (
                  <span className="flex items-center gap-2">
                    <Play className="h-5 w-5 fill-current" /> Iniciar partida
                  </span>
                ) : (
                  <span className="text-base">Falta gente: mínimo de {info.min}{bots ? " (bots valem)" : ""}</span>
                )}
              </Button>
            </div>
          ) : (
            seated && <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-5 text-center text-zinc-400">Aguardando o host iniciar a partida…</div>
          )}

          <details className="rounded-xl border border-white/10 bg-black/40 p-4">
            <summary className="cursor-pointer select-none font-bold text-white">Como jogar</summary>
            <div className="mt-3">
              <RulesList rules={rules} />
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}
