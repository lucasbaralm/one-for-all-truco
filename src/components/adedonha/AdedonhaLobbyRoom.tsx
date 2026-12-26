"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Copy, Crown, Eye, LogOut, Play, Plus, UserX, WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";
import { ChangeGameButton } from "@/components/rooms/RoomSwitch";
import { CATALOG, HARD_LETTERS, MAX_CATEGORIES, MAX_CUSTOM, MAX_CUSTOM_CHARS, MIN_CATEGORIES, cleanCategoryLabel } from "@/lib/adedonha/categories";
import { MAX_PLAYERS, MIN_PLAYERS, ROUND_CHOICES, SECONDS_CHOICES } from "@/lib/adedonha/engine";
import { ROUNDS_LABEL, SECONDS_LABEL } from "@/lib/adedonha/labels";
import { ADEDONHA_ERROR_LABEL, SILENT_ERRORS } from "@/lib/adedonha/protocol";
import { AdedonhaRulesList } from "./AdedonhaRules";
import type { AdedonhaSession } from "./useAdedonhaSession";

// The room's lobby: who is in, and the match settings (host only, everybody sees them live):
// categories (built-in toggles plus up to 4 custom ones), rounds, time per round, hard letters.

export default function AdedonhaLobbyRoom({ session, roomId, onExit }: { session: AdedonhaSession; roomId: string; onExit: () => void }) {
  const { view, me, error, clearError } = session;
  const [copied, setCopied] = useState(false);
  const [custom, setCustom] = useState("");

  // Server refusals (duplicate category, minimum of 3...) show for a moment under the settings.
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(clearError, 3000);
    return () => clearTimeout(t);
    // clearError is a new function on every render: only a new error restarts the timer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);

  if (!view) return null;

  const isHost = view.hostId === me;
  const seated = view.players.some((p) => p.id === me);
  const canStart = view.players.length >= MIN_PLAYERS;
  const full = view.players.length >= MAX_PLAYERS;
  const s = view.settings;
  const selectedCount = s.selected.length;
  const notice = error && !SILENT_ERRORS.has(error) ? (ADEDONHA_ERROR_LABEL[error] ?? "Ação não permitida.") : null;

  const copyLink = async () => {
    const url = `${window.location.origin}/adedonha/${roomId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copie o link da sala:", url);
    }
  };

  const addCustom = () => {
    if (!isHost || !cleanCategoryLabel(custom)) return;
    session.send({ type: "add_category", label: custom });
    setCustom("");
  };

  const chip = (id: string, label: string, removable: boolean) => {
    const on = s.selected.includes(id);
    return (
      <span key={id} className="inline-flex">
        <button
          type="button"
          disabled={!isHost}
          onClick={() => session.send({ type: "toggle_category", id })}
          data-adedonha-category={id}
          aria-pressed={on}
          className={`flex min-h-9 items-center gap-1.5 border px-3 py-1 text-sm font-bold transition-colors disabled:cursor-default ${removable ? "rounded-l-full border-r-0" : "rounded-full"} ${
            on ? "border-cyan-400/70 bg-cyan-500/25 text-cyan-50" : "border-white/15 bg-black/40 text-zinc-400 hover:text-white disabled:hover:text-zinc-400"
          }`}
        >
          {on && <Check className="h-3.5 w-3.5 shrink-0" />}
          <span className="max-w-[14rem] truncate">{label}</span>
        </button>
        {removable && (
          <button
            type="button"
            disabled={!isHost}
            onClick={() => session.send({ type: "remove_category", id })}
            data-adedonha-custom-remove={id}
            aria-label={`Tirar a categoria ${label}`}
            title="Tirar a categoria"
            className={`flex min-h-9 items-center rounded-r-full border px-2 text-zinc-400 hover:text-red-300 disabled:hidden ${on ? "border-cyan-400/70 bg-cyan-500/25" : "border-white/15 bg-black/40"}`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </span>
    );
  };

  return (
    <div className="mx-auto min-h-0 w-full max-w-2xl flex-1 space-y-4 overflow-y-auto pb-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">Adedonha (Stop) · sala</p>
          <h1 className="font-mono text-4xl font-black tracking-[0.25em] text-white">{roomId}</h1>
          <p className="text-sm text-zinc-400">
            {view.players.length}/{MAX_PLAYERS} pessoas. Chame a galera (de {MIN_PLAYERS} a {MAX_PLAYERS}).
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
          {full ? "A sala está cheia. Você está só assistindo." : "Entrando na sala…"}
        </div>
      )}

      {/* categories */}
      <section className="space-y-3 rounded-2xl border border-white/10 bg-black/45 p-3" data-adedonha-categories="">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="font-bold text-white">Categorias</p>
            <p className="text-xs text-zinc-400">{isHost ? "Toque pra ligar ou desligar." : "O host escolhe."} De {MIN_CATEGORIES} a {MAX_CATEGORIES} por partida.</p>
          </div>
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-black text-zinc-200" data-adedonha-selected={selectedCount}>
            {selectedCount} de {MAX_CATEGORIES}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CATALOG.map((c) => chip(c.id, c.label, false))}
          {s.custom.map((c) => chip(c.id, c.label, true))}
        </div>
        {isHost && (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addCustom();
            }}
          >
            <input
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              maxLength={MAX_CUSTOM_CHARS}
              disabled={s.custom.length >= MAX_CUSTOM}
              placeholder={s.custom.length >= MAX_CUSTOM ? `Já tem ${MAX_CUSTOM} categorias suas` : "Sua categoria (ex.: Time de futebol)"}
              aria-label="Nova categoria"
              data-adedonha-custom-input=""
              autoComplete="off"
              className="h-10 min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950/70 px-3 text-base text-white placeholder:text-sm placeholder:text-zinc-600 focus:border-white focus:outline-none disabled:opacity-50"
            />
            <Button type="submit" disabled={!cleanCategoryLabel(custom) || s.custom.length >= MAX_CUSTOM} className="h-10 gap-1 bg-cyan-600 font-bold text-white hover:bg-cyan-700" data-adedonha-custom-add="">
              <Plus className="h-4 w-4" /> Adicionar
            </Button>
          </form>
        )}
        {notice && (
          <p className="text-xs font-bold text-red-300" role="alert" data-adedonha-notice="">
            {notice}
          </p>
        )}
      </section>

      {/* rounds, time, hard letters */}
      <section className="grid gap-2 sm:grid-cols-2">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/45 p-3" data-adedonha-rounds="">
          <p className="font-bold text-white">Rodadas</p>
          <div className="inline-flex rounded-lg bg-black/40 p-0.5">
            {ROUND_CHOICES.map((n) => (
              <button
                key={n}
                type="button"
                disabled={!isHost}
                onClick={() => session.send({ type: "set_rounds", rounds: n })}
                data-rounds={n}
                aria-pressed={s.rounds === n}
                aria-label={ROUNDS_LABEL(n)}
                title={ROUNDS_LABEL(n)}
                className={`h-9 w-10 rounded-md text-sm font-bold transition-colors disabled:cursor-default ${s.rounds === n ? "bg-white text-black" : "text-zinc-400 hover:text-white disabled:hover:text-zinc-400"}`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/45 p-3" data-adedonha-seconds="">
          <p className="font-bold text-white">Tempo por rodada</p>
          <div className="inline-flex rounded-lg bg-black/40 p-0.5">
            {SECONDS_CHOICES.map((n) => (
              <button
                key={n}
                type="button"
                disabled={!isHost}
                onClick={() => session.send({ type: "set_seconds", seconds: n })}
                data-seconds={n}
                aria-pressed={s.seconds === n}
                aria-label={`${n} segundos`}
                title={`${n} segundos`}
                className={`h-9 rounded-md px-2 text-sm font-bold transition-colors disabled:cursor-default ${s.seconds === n ? "bg-white text-black" : "text-zinc-400 hover:text-white disabled:hover:text-zinc-400"}`}
              >
                {SECONDS_LABEL(n)}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          disabled={!isHost}
          onClick={() => session.send({ type: "set_hard_letters", on: !s.hardLetters })}
          aria-pressed={s.hardLetters}
          data-adedonha-hard=""
          className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/45 p-3 text-left disabled:cursor-default sm:col-span-2"
        >
          <span>
            <span className="block font-bold text-white">Letras difíceis</span>
            <span className="block text-xs text-zinc-400">
              {s.hardLetters ? `${[...HARD_LETTERS].join(", ")} podem sair no sorteio.` : `Sem ${[...HARD_LETTERS].join(", ")} no sorteio.`}
            </span>
          </span>
          <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${s.hardLetters ? "bg-cyan-500" : "bg-zinc-700"}`} aria-hidden>
            <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-[left] ${s.hardLetters ? "left-6" : "left-1"}`} />
          </span>
        </button>
      </section>

      {/* players */}
      <div className="space-y-2">
        <div className="grid gap-2 sm:grid-cols-2">
          <AnimatePresence initial={false}>
            {view.players.map((p) => (
              <motion.div
                key={p.id}
                layout
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 16, transition: { duration: 0.15 } }}
                className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/45 p-2.5"
              >
                <div className="relative">
                  <PlayerAvatar avatarUrl={p.avatarUrl} name={p.name} className="h-10 w-10" />
                  <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-zinc-900 ${p.connected ? "bg-emerald-400" : "bg-zinc-500"}`} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-bold text-white">
                    <span className="truncate">{p.name}</span>
                    {p.id === me && <span className="shrink-0 text-xs font-semibold text-zinc-400">(você)</span>}
                    {p.id === view.hostId && <Crown className="h-4 w-4 shrink-0 text-yellow-400" />}
                  </p>
                  <p className="text-xs text-zinc-400">{p.connected ? "Pronto" : "Reconectando…"}</p>
                </div>
                {isHost && p.id !== me && (
                  <button
                    onClick={() => session.send({ type: "kick", playerId: p.id })}
                    aria-label={`Expulsar ${p.name}`}
                    title="Expulsar jogador"
                    className="shrink-0 rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-red-400"
                  >
                    <UserX className="h-4 w-4" />
                  </button>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        {!full && (
          <p className="px-1 text-xs text-zinc-500">
            {MAX_PLAYERS - view.players.length} {MAX_PLAYERS - view.players.length === 1 ? "vaga" : "vagas"}. Manda o link.
          </p>
        )}
      </div>

      {isHost ? (
        <Button
          onClick={() => session.send({ type: "start" })}
          disabled={!canStart}
          className="h-14 w-full rounded-xl bg-cyan-600 text-xl font-bold text-white hover:bg-cyan-700"
          data-adedonha-start=""
        >
          {canStart ? (
            <span className="flex items-center gap-2">
              <Play className="h-5 w-5 fill-current" /> Iniciar partida
            </span>
          ) : (
            "Precisa de pelo menos 2 pessoas"
          )}
        </Button>
      ) : (
        seated && <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-5 text-center text-zinc-400">Aguardando o host iniciar a partida…</div>
      )}

      <details className="rounded-xl border border-white/10 bg-black/40 p-4">
        <summary className="cursor-pointer select-none font-bold text-white">Como jogar</summary>
        <div className="mt-3">
          <AdedonhaRulesList />
        </div>
      </details>
    </div>
  );
}
