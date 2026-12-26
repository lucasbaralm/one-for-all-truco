"use client";

/* This screen is, in large part, a reaction to server events (letters, words, end of
      round) that trigger sound, notice and animation, so the effects below update state. */
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Eye, Heart, HelpCircle, LogOut, SmilePlus, Target, Volume2, VolumeX, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FeedHistoryButton, FeedList } from "@/components/feed/EventFeed";
import { GameOverPanel } from "@/components/GameOverPanel";
import { ChangeGameButton } from "@/components/rooms/RoomSwitch";
import { RoomTitle } from "@/components/rooms/RoomTitle";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";
import { ScoreDelta } from "@/components/game/ScoreDelta";
import { WORD_PENALTY } from "@/lib/forca/engine";
import type { ForcaPlayerView } from "@/lib/forca/engine";
import { FORCA_ERROR_LABEL } from "@/lib/forca/protocol";
import { myChips, resultLabel, standingLine } from "@/lib/forca/summary";
import { TIMING } from "@/lib/forca/timing";
import { MAX_WORD_CHARS, normalize, parseWord } from "@/lib/forca/words";
import { resultHeadline } from "@/lib/gameResult";
import { REACTION_EMOJIS } from "@/lib/party-codes";
import { playerColor } from "@/lib/playerColors";
import { useTurnAlert } from "@/lib/useTurnAlert";
import { ForcaKeyboard } from "./ForcaKeyboard";
import { ForcaRulesDialog } from "./ForcaRules";
import { ForcaWord } from "./ForcaWord";
import { Gallows } from "./Gallows";
import { TurnTimer } from "./TurnTimer";
import { sfx } from "./sfx";
import type { ForcaSession } from "./useForcaSession";

interface ForcaGameProps {
  session: ForcaSession;
  onExit: () => void;
  title: string;
}

/** After sending a guess, ignores another until the server answers (avoids a double click becoming a miss). */
const SEND_LOCK_MS = 900;

/** Only letters (with accent) and space, in uppercase: what the server accepts for the chosen word. */
const cleanWord = (text: string) => text.replace(/[^\p{L} ]/gu, "").toUpperCase();

export default function ForcaGame({ session, onExit, title }: ForcaGameProps) {
  const { view, me } = session;
  const [soundOn, setSoundOn] = useState(true);
  const [showRules, setShowRules] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  /** "Guess the word" panel open + what was typed. */
  const [wordOpen, setWordOpen] = useState(false);
  const [wordText, setWordText] = useState("");
  /** What the chooser is typing as the round's word. */
  const [chooseText, setChooseText] = useState("");
  const lastSend = useRef({ seq: -1, at: 0 });

  useEffect(() => setSoundOn(sfx.isEnabled()), []);

  const phase = view?.phase;
  const eventSeq = view?.eventSeq ?? 0;
  const current = view ? view.players[view.turn] : undefined;
  const mine = view?.players.find((p) => p.id === me);
  const isChooser = !!view && !!mine && view.chooserId === me;
  /** It is my turn to guess. */
  const myTurn = phase === "playing" && !!current && current.id === me;
  /** It is my turn to choose the word. */
  const mustChoose = phase === "choosing" && isChooser;
  const gameOver = phase === "game_over";
  const tried = useMemo(() => new Set((view?.guesses ?? []).map((g) => g.letter)), [view?.guesses]);

  // ── sounds for each thing that happened (only the events of the last action)
  const soundedSeq = useRef<number | null>(null);
  useEffect(() => {
    if (!view) return;
    if (soundedSeq.current === null) {
      soundedSeq.current = view.eventSeq; // first screen (reconnection): does not repeat what already passed
      return;
    }
    if (view.eventSeq === soundedSeq.current) return;
    soundedSeq.current = view.eventSeq;
    for (const e of view.events) {
      if (e.t === "letter") (e.hits > 0 ? sfx.hit : sfx.miss)();
      else if (e.t === "chosen") sfx.chosen();
      else if (e.t === "word" && !e.ok) sfx.wordFail();
      else if (e.t === "won") sfx.solved();
      else if (e.t === "lost") sfx.lost();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventSeq]);

  // ── my turn (to guess or to choose): a "plim"; hidden tab: the title blinks
  useEffect(() => {
    if ((myTurn || mustChoose) && !document.hidden) sfx.yourTurn();
  }, [myTurn, mustChoose]);
  useTurnAlert(myTurn || mustChoose, mustChoose ? "Escolha a palavra!" : "Sua vez!");

  const endSoundFor = useRef(0);
  useEffect(() => {
    if (!view || !gameOver || endSoundFor.current === view.gameNumber) return;
    endSoundFor.current = view.gameNumber;
    if (view.winnerId === me) sfx.win();
    else if (mine) sfx.lose();
  }, [view, gameOver, me, mine]);

  // ── server notices ("não é a sua vez"...) and end of the notice
  useEffect(() => {
    if (!session.error) return;
    setToast({ id: Date.now(), text: FORCA_ERROR_LABEL[session.error] ?? "Ação não permitida." });
    lastSend.current = { seq: -1, at: 0 }; // the server refused: can try again
    session.clearError();
  }, [session]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast((cur) => (cur?.id === toast.id ? null : cur)), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // The turn passed (or the round ended): closes the guess-the-word panel.
  useEffect(() => {
    if (!myTurn) {
      setWordOpen(false);
      setWordText("");
    }
  }, [myTurn]);
  // The choice ended (or was skipped): clears the field for next time.
  useEffect(() => {
    if (phase !== "choosing") setChooseText("");
  }, [phase]);

  const guessLetter = (letter: string) => {
    sfx.unlock();
    if (!myTurn || tried.has(letter)) return;
    const last = lastSend.current;
    if (last.seq === eventSeq && Date.now() - last.at < SEND_LOCK_MS) return;
    lastSend.current = { seq: eventSeq, at: Date.now() };
    session.send({ type: "guess", letter });
  };

  const submitWord = () => {
    const word = normalize(wordText);
    if (!myTurn || word.length < 2) return;
    lastSend.current = { seq: eventSeq, at: Date.now() };
    session.send({ type: "guess_word", word: wordText });
    setWordOpen(false);
    setWordText("");
  };

  const submitChoice = () => {
    if (!mustChoose || !parseWord(chooseText)) return;
    session.send({ type: "choose_word", word: chooseText });
  };

  // ── typing on the real keyboard
  useEffect(() => {
    if (!myTurn) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      const letter = normalize(e.key);
      if (letter.length === 1) guessLetter(letter);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myTurn, eventSeq, tried]);

  if (!view) return null;

  const players = view.players;
  const spectator = !mine;
  const hasOtherHumans = players.some((p) => p.id !== me);
  const roundOver = phase === "round_end";
  const choosing = phase === "choosing";
  const colorOf = (id: string) => playerColor(players, id);
  const chooser = players.find((p) => p.id === view.chooserId);
  const solver = players.find((p) => p.id === view.solvedBy);
  const wonEvent = [...view.events].reverse().find((e) => e.t === "won");
  const awayTurn = phase === "playing" && !!current && !current.connected;
  const chooserName = isChooser ? "Você" : (chooser?.name ?? "Alguém");

  // ── status text
  let statusText = "";
  let statusTone = "text-white";
  if (gameOver) statusText = `${players.find((p) => p.id === view.winnerId)?.name ?? "Alguém"} venceu!`;
  else if (roundOver) {
    if (view.status === "won") statusText = `${solver?.id === me ? "Você completou" : `${solver?.name ?? "Alguém"} completou`} a palavra!`;
    else statusText = "O boneco ficou completo!";
    statusTone = view.status === "won" ? "text-emerald-300" : "text-red-300";
  } else if (choosing) {
    statusTone = isChooser ? "text-yellow-300" : "text-white";
    statusText = isChooser ? "Sua vez de escolher a palavra" : `${chooserName} está escolhendo a palavra…`;
  } else if (myTurn) {
    statusTone = "text-yellow-300";
    statusText = "Sua vez: chute uma letra";
  } else if (isChooser) statusText = "Você escolheu. A galera está chutando";
  else if (current) statusText = `Vez de ${current.name}`;
  if (toast) {
    statusText = toast.text;
    statusTone = "text-red-300";
  }

  return (
    <>
      <div className="relative flex min-h-0 flex-1 flex-col gap-1.5" onPointerDownCapture={() => sfx.unlock()}>
        {/* top */}
        <header className="flex shrink-0 items-center gap-2 pr-11 sm:pr-14">
          <Button variant="secondary" size="sm" onClick={() => setConfirmLeave(true)} className="gap-1 bg-black/50 text-white hover:bg-black/70">
            <LogOut className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Sair</span>
          </Button>
          <span className="min-w-0 flex-1 truncate text-sm font-black tracking-wide text-white/90"><RoomTitle title={title} /></span>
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
              data-forca-status=""
            >
              {statusText}
            </motion.p>
          </AnimatePresence>
        </div>

        {/* stage */}
        <div className="forca-stage">
          <div className="forca-layout">
            {/* players */}
            <div className="forca-players">
              {players.map((p) => (
                <PlayerTile
                  key={p.id}
                  player={p}
                  isMe={p.id === me}
                  isChooser={p.id === view.chooserId && !gameOver}
                  color={colorOf(p.id)}
                  isTurn={(phase === "playing" || choosing) && current?.id === p.id}
                  emojis={session.emojis.filter((e) => e.fromPlayerId === p.id)}
                />
              ))}
            </div>

            {/* the table: round, who chose, lives, gallows and word */}
            <div className="forca-board">
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-black uppercase tracking-wide text-zinc-200" data-forca-round="">
                  Palavra {view.roundNo}/{view.rounds}
                </span>
                {chooser && (
                  <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-black uppercase tracking-wide text-emerald-300" data-forca-chooser="">
                    ✏️ {choosing ? "Escolhe" : "Escolheu"}: {chooserName}
                  </span>
                )}
                <Lives lives={view.lives} max={view.maxLives} />
              </div>

              <div className="forca-boardbody">
                <div className="forca-gallowsbox">
                  <Gallows lives={view.lives} lost={view.status === "lost"} className="forca-gallows" />
                </div>
                <div className="forca-wordcol">
                  {choosing ? (
                    isChooser ? (
                      <form
                        className="flex w-full max-w-md flex-col items-center gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          submitChoice();
                        }}
                        data-forca-choose=""
                      >
                        <p className="text-sm font-black text-yellow-300">Escolha a palavra (ou frase)</p>
                        <input
                          autoFocus
                          value={chooseText}
                          onChange={(e) => setChooseText(cleanWord(e.target.value))}
                          maxLength={MAX_WORD_CHARS}
                          placeholder="ex.: BORBOLETA ou CASA DE PAPEL"
                          aria-label="A palavra da rodada"
                          data-forca-choose-input=""
                          autoComplete="off"
                          autoCapitalize="characters"
                          className="h-11 w-full rounded-lg border border-zinc-700 bg-zinc-950/70 px-3 text-center font-mono text-lg uppercase tracking-widest text-white placeholder:text-sm placeholder:normal-case placeholder:tracking-normal placeholder:text-zinc-600 focus:border-white focus:outline-none"
                        />
                        <p className="text-center text-[0.72rem] font-semibold text-zinc-400">Só letras e espaços. Sem categoria: fale a dica pra galera na call 🎧</p>
                        <Button type="submit" disabled={!parseWord(chooseText)} className="bg-emerald-600 font-bold text-white hover:bg-emerald-700" data-forca-choose-submit="">
                          Confirmar palavra
                        </Button>
                        <div className="w-full max-w-sm">
                          <TurnTimer deadline={view.turnDeadline} serverNow={session.serverNow} turnKey={`c-${view.gameNumber}-${view.roundNo}`} mine totalMs={TIMING.CHOOSE_MS} />
                        </div>
                      </form>
                    ) : (
                      <div className="flex w-full max-w-sm flex-col items-center gap-2 text-center" data-forca-waiting="">
                        <motion.span animate={{ rotate: [0, -12, 12, 0] }} transition={{ repeat: Infinity, duration: 1.6 }} className="text-4xl">
                          ✏️
                        </motion.span>
                        <p className="text-base font-black text-white">{chooserName} está escolhendo a palavra…</p>
                        <p className="text-xs font-semibold text-zinc-400">Abra o ouvido: a dica vem pela call.</p>
                        <div className="w-full">
                          <TurnTimer deadline={view.turnDeadline} serverNow={session.serverNow} turnKey={`c-${view.gameNumber}-${view.roundNo}`} mine={false} totalMs={TIMING.CHOOSE_MS} />
                        </div>
                      </div>
                    )
                  ) : (
                    <>
                      <ForcaWord pattern={view.pattern} tried={tried} status={view.status} secret={isChooser && phase === "playing" ? view.word : null} />
                      <div className="forca-wordfoot">
                        <AnimatePresence mode="wait" initial={false}>
                          {roundOver ? (
                            <motion.div
                              key={`end-${view.roundNo}-${view.status}`}
                              initial={{ opacity: 0, y: 8 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0 }}
                              className={`rounded-xl px-3 py-1.5 text-center text-sm font-black ${view.status === "won" ? "bg-emerald-500/20 text-emerald-200" : "bg-red-500/20 text-red-200"}`}
                              data-forca-roundend={view.status ?? ""}
                            >
                              {view.status === "won" ? (
                                <>
                                  🎉 {solver?.id === me ? "Você" : (solver?.name ?? "Alguém")} completou{wonEvent && wonEvent.t === "won" ? ` · +${wonEvent.points} pontos` : ""}
                                  {wonEvent && wonEvent.t === "won" && wonEvent.chooser > 0 ? ` · ✏️ ${chooserName} +${wonEvent.chooser}` : ""}
                                </>
                              ) : (
                                <>☠️ O boneco ficou completo, era {view.word}</>
                              )}
                              <span className="mt-0.5 block text-[0.7rem] font-semibold opacity-75">{view.roundNo >= view.rounds ? "Fim da partida logo mais…" : "Próxima palavra já já…"}</span>
                            </motion.div>
                          ) : awayTurn ? (
                            <motion.p key="away" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-center text-xs font-bold text-zinc-400">
                              📡 {current?.name} está fora, a vez passa já já
                            </motion.p>
                          ) : phase === "playing" ? (
                            <motion.div key="timer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="w-full max-w-sm">
                              <TurnTimer deadline={view.turnDeadline} serverNow={session.serverNow} turnKey={`${view.gameNumber}-${view.roundNo}-${view.eventSeq}`} mine={myTurn} />
                            </motion.div>
                          ) : null}
                        </AnimatePresence>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* keyboard + guess the word */}
            <div className="forca-controls">
              <ForcaKeyboard guesses={view.guesses} colorOf={colorOf} enabled={myTurn} onPick={guessLetter} />
              {!spectator && !isChooser && (
                <div className="flex min-h-10 items-center justify-center gap-2">
                  {wordOpen ? (
                    <form
                      className="flex w-full max-w-md flex-wrap items-center justify-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        submitWord();
                      }}
                    >
                      <input
                        autoFocus
                        value={wordText}
                        onChange={(e) => setWordText(cleanWord(e.target.value))}
                        maxLength={MAX_WORD_CHARS}
                        placeholder={`${view.pattern.filter((c) => c !== " ").length} letras`}
                        aria-label="A palavra inteira"
                        data-forca-word-input=""
                        autoComplete="off"
                        className="h-9 min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950/70 px-3 font-mono text-base uppercase tracking-widest text-white placeholder:text-zinc-600 focus:border-white focus:outline-none"
                      />
                      <Button type="submit" size="sm" disabled={normalize(wordText).length < 2} className="bg-emerald-600 font-bold text-white hover:bg-emerald-700" data-forca-word-submit="">
                        Chutar
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setWordOpen(false)} className="text-zinc-400">
                        Cancelar
                      </Button>
                      <p className="w-full text-center text-[0.7rem] font-semibold text-amber-300">
                        {view.lives <= WORD_PENALTY ? "Se errar, o boneco fecha pra todo mundo!" : `Errar custa ${WORD_PENALTY} partes do boneco.`}
                      </p>
                    </form>
                  ) : (
                    <Button size="sm" variant="secondary" disabled={!myTurn} onClick={() => setWordOpen(true)} className="gap-1.5 font-bold" data-forca-word-open="">
                      <Target className="h-3.5 w-3.5" /> Chutar a palavra
                    </Button>
                  )}
                </div>
              )}
            </div>

            {/* history (wide screens only; otherwise, the top button) */}
            <div className="forca-feed">
              <FeedList entries={session.feed} visible={9} />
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

      {/* end of game */}
      <AnimatePresence>
        {gameOver && view.standings && (
          <GameOverPanel
            key="game-over"
            headline={resultHeadline(
              view.standings.map((s) => ({ id: s.playerId, name: s.name })),
              view.winnerId,
              mine ? me : null
            )}
            myStats={myChips(view.standings.find((s) => s.playerId === me))}
            rows={view.standings.map((s) => ({
              id: s.playerId,
              name: s.name,
              color: colorOf(s.playerId),
              detail: resultLabel(s),
              stats: standingLine(s),
              isMe: s.playerId === me,
            }))}
            actions={[
              ...(!spectator ? [{ label: "Voltar para a sala", onClick: session.playAgain, primary: true }] : []),
              { label: "Sair", onClick: onExit, icon: <LogOut className="h-4 w-4" /> },
            ]}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>{showRules && <ForcaRulesDialog onClose={() => setShowRules(false)} />}</AnimatePresence>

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
                {spectator ? "Você deixa de assistir a esta sala." : "A sua vez é pulada enquanto você estiver fora. A partida fica salva na sala."}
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

// ── Figure: parts still missing ────────────────────────────────────────

function Lives({ lives, max }: { lives: number; max: number }) {
  return (
    <span className="flex items-center gap-0.5" data-forca-lives={lives} aria-label={`${lives} de ${max} partes restantes no boneco`}>
      {Array.from({ length: max }, (_, i) => {
        const alive = i < lives;
        return (
          <motion.span key={i} animate={alive ? { scale: 1 } : { scale: [1.5, 1] }} transition={{ duration: 0.3 }} className="inline-flex">
            <Heart className={`h-3.5 w-3.5 ${alive ? "fill-red-500 text-red-500" : "text-zinc-600"}`} />
          </motion.span>
        );
      })}
    </span>
  );
}

// ── Player ────────────────────────────────────────────────────────────────

function PlayerTile({
  player,
  isMe,
  isChooser,
  color,
  isTurn,
  emojis,
}: {
  player: ForcaPlayerView;
  isMe: boolean;
  isChooser: boolean;
  color: string;
  isTurn: boolean;
  emojis: { id: string; emoji: string }[];
}) {
  const away = !player.connected;
  return (
    <motion.div
      data-forca-tile={player.id}
      data-turn={isTurn ? "true" : "false"}
      data-chooser={isChooser ? "true" : "false"}
      className="forca-tile relative rounded-xl border bg-black/70"
      style={{
        borderTopColor: isTurn ? "#facc15" : "rgba(255,255,255,0.12)",
        borderRightColor: isTurn ? "#facc15" : "rgba(255,255,255,0.12)",
        borderBottomColor: isTurn ? "#facc15" : "rgba(255,255,255,0.12)",
        borderLeftColor: color,
        borderLeftWidth: 4,
        boxShadow: isTurn ? "0 0 0 2px rgba(250,204,21,0.55), 0 0 18px rgba(250,204,21,0.35)" : undefined,
        opacity: away ? 0.55 : 1,
      }}
      animate={isTurn ? { scale: 1.03 } : { scale: 1 }}
      transition={{ duration: 0.2 }}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <PlayerAvatar avatarUrl={player.avatarUrl} name={player.name} className="h-6 w-6 shrink-0 text-[0.6rem]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.72rem] font-bold leading-tight text-white">
            {player.name}
            {isMe && <span className="ml-1 text-[0.6rem] font-semibold text-zinc-400">(você)</span>}
          </p>
          <p className="truncate text-[0.6rem] leading-tight text-zinc-400">{away ? "desconectado" : isChooser ? "✏️ escolhe a palavra" : " "}</p>
        </div>
        <span className="shrink-0 text-base font-black tabular-nums text-white" data-forca-score={player.id}>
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
