"use client";

/* Reacts to what the server says (errors, end of the match) with a notice and sounds: that is why effects update state. */
/* eslint-disable react-hooks/set-state-in-effect */

import "./roomkit.css";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Eye, HelpCircle, LogOut, SmilePlus, Volume2, VolumeX, WifiOff } from "lucide-react";
import { FeedHistoryButton } from "@/components/feed/EventFeed";
import { type GameOverRow, GameOverPanel } from "@/components/GameOverPanel";
import { ChangeGameButton } from "@/components/rooms/RoomSwitch";
import { RoomTitle } from "@/components/rooms/RoomTitle";
import { Button } from "@/components/ui/button";
import type { Game } from "@/lib/games";
import { type ResultHeadline, resultHeadline } from "@/lib/gameResult";
import { REACTION_EMOJIS } from "@/lib/party-codes";
import { useTurnAlert } from "@/lib/useTurnAlert";
import { type Rule, RulesDialog } from "./Rules";
import { type KitSfx, kitSfx } from "./sfx";
import { type KitView, type SeatSession, isSoloVsBots } from "./useSeatSession";

// The frame of a match in the newer games: header with the buttons, the status line, reactions, rules, leaving and the
// end of match panel. What goes on the table is up to each game (children, inside .kit-stage).

export type StatusTone = "me" | "good" | "bad" | "info";
const TONE: Record<StatusTone, string> = { me: "text-yellow-300", good: "text-emerald-300", bad: "text-red-300", info: "text-white" };

export interface MatchEnd {
  /** In order, the winner first. */
  rows: Omit<GameOverRow, "isMe">[];
  chips?: string[];
  /** Only when the usual "Você venceu!" doesn't fit (a draw). */
  headline?: ResultHeadline;
  /** Only when winning is not being `winnerId` (the second person of a pair). */
  won?: boolean;
}

interface GameFrameProps<V extends KitView, M> {
  game: Game;
  session: SeatSession<V, M>;
  title: string;
  onExit: () => void;
  status: { text: string; tone?: StatusTone };
  /** Something waits for me right now: a sound, and the tab title blinks if I am elsewhere. */
  myTurn?: string | false;
  rules: readonly Rule[];
  errorLabels: Record<string, string>;
  /** null while the last move is still being shown. */
  end: MatchEnd | null;
  /** What leaving in the middle means in this game. */
  leaveText?: string;
  /** More buttons for the header. */
  tools?: ReactNode;
  sfx?: KitSfx;
  children: ReactNode;
}

export const headerButton = "flex h-8 w-8 items-center justify-center rounded-lg bg-black/50 text-white hover:bg-black/70";

export function GameFrame<V extends KitView, M>({ game, session, title, onExit, status, myTurn = false, rules, errorLabels, end, leaveText, tools, sfx = kitSfx, children }: GameFrameProps<V, M>) {
  const { view, me, error, clearError } = session;
  const [soundOn, setSoundOn] = useState(true);
  const [showRules, setShowRules] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  useEffect(() => setSoundOn(sfx.isEnabled()), [sfx]);

  useEffect(() => {
    if (!error) return;
    setToast({ id: Date.now(), text: errorLabels[error] ?? "Isso não dá agora." });
    clearError();
  }, [error, clearError, errorLabels]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (myTurn && !document.hidden) sfx.yourTurn();
  }, [myTurn, sfx]);
  useTurnAlert(!!myTurn, myTurn || "");

  const seated = !!view?.players.some((p) => p.id === me);
  const over = !!end;
  const won = end?.won ?? view?.winnerId === me;
  const drawn = !view?.winnerId;
  const sounded = useRef(false);
  useEffect(() => {
    if (!over) sounded.current = false; // a new match on the same screen
    if (!over || !seated || sounded.current) return;
    sounded.current = true;
    if (won) sfx.win();
    else if (drawn) sfx.draw();
    else sfx.lose();
  }, [over, seated, won, drawn, sfx]);

  if (!view) return null;
  const solo = isSoloVsBots(view, me);
  const others = view.players.some((p) => p.id !== me && !p.bot);
  const shown = toast ? { text: toast.text, tone: "bad" as const } : status;

  return (
    <>
      <div className="relative flex min-h-0 flex-1 flex-col gap-1.5" onPointerDownCapture={() => sfx.unlock()} data-kit-game={game} data-phase={view.phase}>
        <header className="kit-header flex shrink-0 items-center gap-2 pr-11 sm:pr-14">
          <Button variant="secondary" size="sm" onClick={() => setConfirmLeave(true)} className="gap-1 bg-black/50 text-white hover:bg-black/70" aria-label="Sair">
            <LogOut className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Sair</span>
          </Button>
          <span className="min-w-0 flex-1 truncate text-sm font-black tracking-wide text-white/90">
            <RoomTitle title={title} />
          </span>
          {session.status === "reconnecting" && (
            <span className="flex items-center gap-1 rounded-full bg-red-500/20 px-2 py-0.5 text-xs font-bold text-red-300">
              <WifiOff className="h-3 w-3" /> <span className="max-sm:hidden">reconectando</span>
            </span>
          )}
          {!seated && (
            <span className="flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-xs font-bold text-zinc-200" data-kit-watching="">
              <Eye className="h-3 w-3" /> <span className="max-sm:hidden">assistindo</span>
            </span>
          )}
          <div className="kit-header-buttons flex items-center gap-1">
            {tools}
            <ChangeGameButton variant="header" />
            <FeedHistoryButton entries={session.feed} />
            {others && seated && (
              <button onClick={() => setShowEmojis((v) => !v)} aria-label="Reações" className={headerButton}>
                <SmilePlus className="h-4 w-4" />
              </button>
            )}
            <button
              onClick={() => {
                sfx.setEnabled(!soundOn);
                setSoundOn(!soundOn);
                if (!soundOn) sfx.unlock();
              }}
              aria-label={soundOn ? "Desligar som" : "Ligar som"}
              className={headerButton}
            >
              {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button onClick={() => setShowRules(true)} aria-label="Regras" className={headerButton}>
              <HelpCircle className="h-4 w-4" />
            </button>
          </div>
        </header>

        <div className="flex h-7 shrink-0 items-center justify-center" role="status">
          {/* no exit animation: the text of the moment is always the one on screen */}
          <motion.p key={shown.text} className={`truncate text-sm font-black sm:text-base ${TONE[shown.tone ?? "info"]}`} initial={{ y: -6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.18 }} data-kit-status="">
            {shown.text}
          </motion.p>
        </div>

        <div className="kit-stage">{children}</div>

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

      <AnimatePresence>
        {end && (
          <GameOverPanel
            key="game-over"
            headline={end.headline ?? resultHeadline(end.rows, view.winnerId, seated ? me : null)}
            myStats={end.chips}
            rows={end.rows.map((r) => ({ ...r, isMe: r.id === me }))}
            actions={[
              ...(seated ? [{ label: solo ? "Jogar de novo" : "Voltar para a sala", onClick: session.playAgain, primary: true }] : []),
              { label: "Sair", onClick: onExit, icon: <LogOut className="h-4 w-4" /> },
            ]}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>{showRules && <RulesDialog title="Como jogar" rules={rules} onClose={() => setShowRules(false)} />}</AnimatePresence>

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
              <p className="mb-4 text-sm text-zinc-400">{!seated ? "Você deixa de assistir a esta sala." : (leaveText ?? "A sua vez é pulada enquanto você estiver fora. Dá pra voltar pelo mesmo link.")}</p>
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

/** The reactions floating over somebody's name: put it inside a `relative` box. */
export function Reactions({ session, of }: { session: { emojis: { id: string; emoji: string; fromPlayerId: string }[] }; of: string }) {
  return (
    <AnimatePresence>
      {session.emojis
        .filter((e) => e.fromPlayerId === of)
        .map((e) => (
          <motion.span key={e.id} className="pointer-events-none absolute -top-2 right-1 z-30 text-2xl" initial={{ y: 8, opacity: 0, scale: 0.6 }} animate={{ y: -10, opacity: 1, scale: 1.15 }} exit={{ y: -28, opacity: 0 }}>
            {e.emoji}
          </motion.span>
        ))}
    </AnimatePresence>
  );
}

/** Runs `play` once for each new batch of events; the first screen (a reload) doesn't repeat what already happened. */
export function useEventSounds<V extends KitView>(view: V | null, play: (view: V) => void) {
  const heard = useRef<number | null>(null);
  const seq = view?.eventSeq ?? null;
  useEffect(() => {
    if (!view || seq === null) return;
    const before = heard.current;
    heard.current = seq;
    if (before !== null && before !== seq) play(view);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);
}
