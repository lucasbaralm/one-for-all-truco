"use client";

/* This screen is mostly a reaction to server events (draw, STOP, results) that trigger sounds,
   toasts and animations, which is why the effects below set state. */
/* eslint-disable react-hooks/set-state-in-effect */

import { ReactNode, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Crown, Eye, HelpCircle, LogOut, SmilePlus, Volume2, VolumeX, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FeedHistoryButton, FeedList } from "@/components/feed/EventFeed";
import { GameOverPanel } from "@/components/GameOverPanel";
import { ChangeGameButton } from "@/components/rooms/RoomSwitch";
import { RoomTitle } from "@/components/rooms/RoomTitle";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";
import { ScoreDelta } from "@/components/game/ScoreDelta";
import { letterPool } from "@/lib/adedonha/categories";
import type { AdedonhaPlayerView, AdedonhaView } from "@/lib/adedonha/engine";
import { ADEDONHA_ERROR_LABEL, SILENT_ERRORS } from "@/lib/adedonha/protocol";
import { adedonhaHeadline, myChips, resultLabel, standingLine } from "@/lib/adedonha/summary";
import { REACTION_EMOJIS } from "@/lib/party-codes";
import { playerColor } from "@/lib/playerColors";
import { useTurnAlert } from "@/lib/useTurnAlert";
import { AdedonhaRulesDialog } from "./AdedonhaRules";
import { ReviewPanel } from "./ReviewPanel";
import { WritingPanel } from "./WritingPanel";
import { sfx } from "./sfx";
import type { AdedonhaSession } from "./useAdedonhaSession";
import "./adedonha.css";

interface AdedonhaGameProps {
  session: AdedonhaSession;
  onExit: () => void;
  title: string;
}

/** The status line of the current phase, from the viewer's point of view. */
function statusOf(view: AdedonhaView, me: string, seated: boolean): { text: string; tone: string } {
  const nameOf = (id: string | null) => (id === me ? "você" : (view.players.find((p) => p.id === id)?.name ?? "alguém"));
  switch (view.phase) {
    case "drawing":
      return { text: `Sorteando a letra da rodada ${view.roundNo}…`, tone: "text-cyan-200" };
    case "writing":
      return seated ? { text: `Valendo! Tudo com a letra ${view.letter}`, tone: "text-yellow-300" } : { text: `Valendo a letra ${view.letter}`, tone: "text-white" };
    case "stopping":
      return view.stopReason === "time" ? { text: "Tempo esgotado", tone: "text-amber-300" } : { text: `STOP! (${nameOf(view.stoppedBy)})`, tone: "text-red-300" };
    case "review":
      return seated ? { text: "Conferência: marque o que não vale", tone: "text-white" } : { text: "Conferência das respostas", tone: "text-white" };
    case "results": {
      const mine = view.roundPoints?.[me];
      return { text: mine !== undefined && seated ? `Você fez ${mine} nesta rodada` : `Resultado da rodada ${view.roundNo}`, tone: "text-emerald-300" };
    }
    case "game_over": {
      const top = (view.standings ?? []).filter((s) => s.rank === 1);
      return { text: top.length > 1 ? "Empate no 1º lugar!" : `${top[0]?.name ?? "Alguém"} venceu!`, tone: "text-yellow-300" };
    }
    default:
      return { text: "", tone: "text-white" };
  }
}

export default function AdedonhaGame({ session, onExit, title }: AdedonhaGameProps) {
  const { view, me } = session;
  const [soundOn, setSoundOn] = useState(true);
  const [showRules, setShowRules] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);

  useEffect(() => setSoundOn(sfx.isEnabled()), []);

  const phase = view?.phase;
  const eventSeq = view?.eventSeq ?? 0;
  const mine = view?.players.find((p) => p.id === me);
  const seated = !!mine;
  const gameOver = phase === "game_over";

  // ── sounds of what just happened (only the events of the last change)
  const soundedSeq = useRef<number | null>(null);
  useEffect(() => {
    if (!view) return;
    if (soundedSeq.current === null) {
      soundedSeq.current = view.eventSeq; // first screen (reconnection): don't replay the past
      return;
    }
    if (view.eventSeq === soundedSeq.current) return;
    soundedSeq.current = view.eventSeq;
    let scored = false;
    for (const e of view.events) {
      if (e.t === "draw") sfx.draw();
      else if (e.t === "round") sfx.letter();
      else if (e.t === "stop") sfx.stop();
      else if (e.t === "time") sfx.timeUp();
      else if (e.t === "scored" && !scored) {
        scored = true;
        sfx.roundScore(view.roundPoints?.[me] ?? 0);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventSeq]);

  // ── tab in the background: the title blinks while there is something for me to do
  const writingNow = phase === "writing" && seated;
  const reviewNow = phase === "review" && seated && !mine?.ready;
  useTurnAlert(writingNow || reviewNow, writingNow ? `Valendo! Letra ${view?.letter ?? ""}` : "Conferência!");

  const endSoundFor = useRef(0);
  useEffect(() => {
    if (!view || !gameOver || endSoundFor.current === view.gameNumber) return;
    endSoundFor.current = view.gameNumber;
    const mineStanding = view.standings?.find((s) => s.playerId === me);
    if (mineStanding?.rank === 1) sfx.win();
    else if (mineStanding) sfx.lose();
  }, [view, gameOver, me]);

  // ── server notices ("fill everything first"...) and the end of the notice
  useEffect(() => {
    if (!session.error) return;
    if (!SILENT_ERRORS.has(session.error)) setToast({ id: Date.now(), text: ADEDONHA_ERROR_LABEL[session.error] ?? "Ação não permitida." });
    session.clearError();
  }, [session]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast((cur) => (cur?.id === toast.id ? null : cur)), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  if (!view) return null;

  const players = view.players;
  const spectator = !seated;
  const hasOtherHumans = players.some((p) => p.id !== me);
  const colorOf = (id: string) => playerColor(players, id);
  const writingPhase = phase === "drawing" || phase === "writing" || phase === "stopping";
  const stopperName = view.stoppedBy === me ? "você" : (players.find((p) => p.id === view.stoppedBy)?.name ?? null);
  const pool = letterPool(view.settings.hardLetters)
    .filter((l) => !view.usedLetters.includes(l))
    .join("");

  let { text: statusText, tone: statusTone } = statusOf(view, me, seated);
  if (toast) {
    statusText = toast.text;
    statusTone = "text-red-300";
  }

  return (
    <>
      <div className="relative flex min-h-0 flex-1 flex-col gap-1.5" onPointerDownCapture={() => sfx.unlock()} data-adedonha-phase={phase}>
        {/* top */}
        <header className="flex shrink-0 items-center gap-2 pr-11 sm:pr-14">
          <Button variant="secondary" size="sm" onClick={() => setConfirmLeave(true)} className="gap-1 bg-black/50 text-white hover:bg-black/70">
            <LogOut className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Sair</span>
          </Button>
          <span className="min-w-0 flex-1 truncate text-sm font-black tracking-wide text-white/90">
            <RoomTitle title={title} /> <span className="hidden font-semibold text-white/50 sm:inline">· Adedonha (Stop)</span>
          </span>
          {session.status === "reconnecting" && (
            <span className="flex items-center gap-1 rounded-full bg-red-500/20 px-2 py-0.5 text-xs font-bold text-red-300">
              <WifiOff className="h-3 w-3" /> reconectando
            </span>
          )}
          {spectator && (
            <span className="flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-xs font-bold text-zinc-200">
              <Eye className="h-3 w-3" /> assistindo
            </span>
          )}
          <div className="flex items-center gap-1">
            <ChangeGameButton variant="header" />
            <FeedHistoryButton entries={session.feed} />
            {hasOtherHumans && !spectator && (
              <button onClick={() => setShowEmojis((v) => !v)} aria-label="Reações" className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/50 text-white hover:bg-black/70">
                <SmilePlus className="h-4 w-4" />
              </button>
            )}
            <button
              onClick={() => {
                const next = !soundOn;
                sfx.setEnabled(next);
                setSoundOn(next);
                if (next) sfx.unlock();
              }}
              aria-label={soundOn ? "Desligar som" : "Ligar som"}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/50 text-white hover:bg-black/70"
            >
              {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button onClick={() => setShowRules(true)} aria-label="Regras" className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/50 text-white hover:bg-black/70">
              <HelpCircle className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* status */}
        <div className="flex h-7 shrink-0 items-center justify-center gap-2">
          <AnimatePresence mode="wait">
            <motion.p
              key={statusText}
              className={`truncate text-sm font-black sm:text-base ${statusTone}`}
              initial={{ y: -8, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 8, opacity: 0 }}
              transition={{ duration: 0.18 }}
              data-adedonha-status=""
            >
              {statusText}
            </motion.p>
          </AnimatePresence>
        </div>

        {/* stage */}
        <div className="ade-stage">
          <div className="ade-layout">
            <div className="ade-players">
              {players.map((p) => (
                <PlayerTile
                  key={p.id}
                  player={p}
                  view={view}
                  isMe={p.id === me}
                  isHost={p.id === view.hostId}
                  color={colorOf(p.id)}
                  emojis={session.emojis.filter((e) => e.fromPlayerId === p.id)}
                />
              ))}
            </div>

            {writingPhase ? (
              <WritingPanel key={`${view.gameNumber}-${view.roundNo}`} session={session} view={view} seated={seated} pool={pool} stopperName={stopperName} />
            ) : (
              <ReviewPanel session={session} view={view} seated={seated} colorOf={colorOf} />
            )}

            {/* history (wide screens only; elsewhere, the header button) */}
            <div className="ade-feed">
              <FeedList entries={session.feed} visible={10} />
            </div>
          </div>
        </div>

        {/* reactions */}
        <AnimatePresence>
          {showEmojis && (
            <motion.div
              className="absolute right-0 top-10 z-40 flex gap-1 rounded-2xl border border-white/10 bg-zinc-900/95 p-1.5 shadow-xl sm:right-1 sm:top-12"
              initial={{ opacity: 0, y: -6, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6 }}
            >
              {REACTION_EMOJIS.map((e) => (
                <button
                  key={e}
                  onClick={() => {
                    session.sendEmoji(e);
                    sfx.emoji();
                    setShowEmojis(false);
                  }}
                  className="rounded-lg p-1 text-xl transition-transform hover:scale-125 hover:bg-white/10 sm:text-2xl"
                >
                  {e}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* end of the match */}
      <AnimatePresence>
        {gameOver && view.standings && (
          <GameOverPanel
            key="game-over"
            headline={adedonhaHeadline(view.standings, seated ? me : null)}
            myStats={myChips(view.standings.find((s) => s.playerId === me))}
            rows={view.standings.map((s) => ({
              id: s.playerId,
              name: s.name,
              color: colorOf(s.playerId),
              detail: resultLabel(s),
              stats: standingLine(s, view.standings!),
              isMe: s.playerId === me,
              rank: s.rank,
            }))}
            actions={[
              ...(!spectator ? [{ label: "Voltar para a sala", onClick: session.playAgain, primary: true }] : []),
              { label: "Sair", onClick: onExit, icon: <LogOut className="h-4 w-4" /> },
            ]}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>{showRules && <AdedonhaRulesDialog onClose={() => setShowRules(false)} />}</AnimatePresence>

      <AnimatePresence>
        {confirmLeave && (
          <motion.div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setConfirmLeave(false)}
          >
            <motion.div className="w-full max-w-xs rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-center shadow-2xl" initial={{ scale: 0.9 }} animate={{ scale: 1 }} onClick={(e) => e.stopPropagation()}>
              <p className="mb-1 text-lg font-black text-white">Sair da partida?</p>
              <p className="mb-4 text-sm text-zinc-400">
                {spectator ? "Você deixa de assistir a esta sala." : "O que você já escreveu continua valendo, e dá pra voltar pela mesma sala."}
              </p>
              <div className="flex gap-2">
                <Button variant="secondary" className="flex-1" onClick={() => setConfirmLeave(false)}>
                  Continuar
                </Button>
                <Button className="flex-1 bg-red-600 text-white hover:bg-red-700" onClick={onExit}>
                  Sair
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

// ── Player ─────────────────────────────────────────────────────────────────

function PlayerTile({
  player,
  view,
  isMe,
  isHost,
  color,
  emojis,
}: {
  player: AdedonhaPlayerView;
  view: AdedonhaView;
  isMe: boolean;
  isHost: boolean;
  color: string;
  emojis: { id: string; emoji: string }[];
}) {
  const away = !player.connected;
  const total = view.categories.length;
  const writing = view.phase === "drawing" || view.phase === "writing" || view.phase === "stopping";
  const stopper = view.phase === "stopping" && view.stoppedBy === player.id;
  const points = view.roundPoints?.[player.id];
  const edge = stopper ? "#f87171" : isMe ? "rgba(255,255,255,0.5)" : "rgba(255,255,255,0.12)";

  let line: ReactNode = " ";
  if (away) line = "desconectado";
  else if (view.phase === "review") line = player.ready ? <span className="text-emerald-300">✓ pronto</span> : "conferindo…";
  else if ((view.phase === "results" || view.phase === "game_over") && points !== undefined) line = <span className="font-black text-emerald-300">+{points}</span>;
  else if (stopper) line = <span className="font-black text-red-300">🛑 STOP!</span>;

  return (
    <motion.div
      data-adedonha-player={player.id}
      data-filled={player.filled}
      data-ready={player.ready ? "true" : "false"}
      className="ade-tile relative rounded-xl border bg-black/70"
      title={isMe ? `${player.name} (você)` : player.name}
      style={{
        // One property per side: mixing the `borderColor` shorthand with `borderLeftColor` makes React warn on rerender.
        borderTopColor: edge,
        borderRightColor: edge,
        borderBottomColor: edge,
        borderLeftColor: color,
        borderLeftWidth: 4,
        background: isMe ? "rgba(39,39,42,0.85)" : undefined,
        opacity: away ? 0.55 : 1,
      }}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <PlayerAvatar avatarUrl={player.avatarUrl} name={player.name} className="h-6 w-6 shrink-0 text-[0.6rem]" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 truncate text-[0.72rem] font-bold leading-tight text-white">
            <span className="truncate">{isMe ? "Você" : player.name}</span>
            {isHost && <Crown className="h-3 w-3 shrink-0 text-yellow-400" aria-label="host" />}
          </p>
          {writing && !away && !stopper ? (
            <div className="mt-0.5 flex items-center gap-1" aria-label={`${player.filled} de ${total} preenchidas`}>
              <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${total ? (player.filled / total) * 100 : 0}%`, background: player.filled >= total ? "#34d399" : color }} />
              </div>
              <span className="shrink-0 text-[0.6rem] font-bold tabular-nums text-zinc-300">
                {player.filled}/{total}
              </span>
              {player.filled >= total && total > 0 && <Check className="h-3 w-3 shrink-0 text-emerald-400" />}
            </div>
          ) : (
            <p className="truncate text-[0.6rem] leading-tight text-zinc-400">{line}</p>
          )}
        </div>
        <span className="shrink-0 text-base font-black tabular-nums text-white" data-adedonha-score={player.id}>
          <ScoreDelta value={player.score} tone="good" delayMs={0}>
            {(n) => <>{n}</>}
          </ScoreDelta>
        </span>
      </div>
      <AnimatePresence>
        {emojis.map((e) => (
          <motion.span
            key={e.id}
            className="pointer-events-none absolute left-1/2 top-0 z-50 text-2xl"
            initial={{ y: 0, opacity: 0, scale: 0.4 }}
            animate={{ y: -34, opacity: [0, 1, 1, 0], scale: 1.3 }}
            transition={{ duration: 2, ease: "easeOut" }}
          >
            {e.emoji}
          </motion.span>
        ))}
      </AnimatePresence>
    </motion.div>
  );
}
