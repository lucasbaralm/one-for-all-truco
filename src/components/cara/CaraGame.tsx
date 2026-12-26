"use client";

/* This screen reacts to server events (questions, answers, guesses) with sound, notices and animation, so some
   effects below update state. */
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Eye, HelpCircle, ListChecks, LogOut, Mic, RotateCcw, Send, SmilePlus, Target, Volume2, VolumeX, WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FeedHistoryButton } from "@/components/feed/EventFeed";
import { GameOverPanel } from "@/components/GameOverPanel";
import { ChangeGameButton } from "@/components/rooms/RoomSwitch";
import { RoomTitle } from "@/components/rooms/RoomTitle";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";
import { DECK_LABEL, POKEMON_TYPES, QUESTION_IDEAS, SERIES, characterOf, dexLabel } from "@/lib/cara/catalog";
import { Answer, CaraPlayerView, MAX_QUESTION_CHARS, Question, QuestionResult, cleanQuestion, validQuestion } from "@/lib/cara/engine";
import { ANSWER_LABEL } from "@/lib/cara/feed";
import { CARA_ERROR_LABEL } from "@/lib/cara/protocol";
import { myChips, resultLabel, standingLine } from "@/lib/cara/summary";
import { TIMING } from "@/lib/cara/timing";
import { resultHeadline } from "@/lib/gameResult";
import { REACTION_EMOJIS } from "@/lib/party-codes";
import { playerColor } from "@/lib/playerColors";
import { useTurnAlert } from "@/lib/useTurnAlert";
import { CaraRulesDialog } from "./CaraRules";
import { CharacterCard } from "./CharacterCard";
import { sfx } from "./sfx";
import type { CaraSession } from "./useCaraSession";
import "./cara.css";

interface CaraGameProps {
  session: CaraSession;
  onExit: () => void;
  title: string;
}

/** Question ideas for each deck: a click fills the field (the player can still edit it). */
const ANSWER_STYLE: Record<Answer, string> = {
  yes: "bg-emerald-500 text-emerald-950",
  no: "bg-red-500 text-white",
  unsure: "bg-zinc-500 text-white",
};

/** Ticks while `active` (countdowns on screen). */
function useNow(active: boolean, clock: () => number, everyMs = 250) {
  const [now, setNow] = useState(() => clock());
  useEffect(() => {
    if (!active) return;
    setNow(clock());
    const t = setInterval(() => setNow(clock()), everyMs);
    return () => clearInterval(t);
  }, [active, clock, everyMs]);
  return now;
}

export default function CaraGame({ session, onExit, title }: CaraGameProps) {
  const { view, me } = session;
  const [soundOn, setSoundOn] = useState(true);
  const [showRules, setShowRules] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [question, setQuestion] = useState("");
  const [guessMode, setGuessMode] = useState(false);
  const [guessPick, setGuessPick] = useState<string | null>(null);
  /** Flips already sent but not yet confirmed by the server (the card turns at once). */
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({});

  useEffect(() => setSoundOn(sfx.isEnabled()), []);

  const phase = view?.phase;
  const eventSeq = view?.eventSeq ?? 0;
  const mine = view?.players.find((p) => p.id === me);
  const other = view?.players.find((p) => p.id !== me);
  // Against the test bot there is nobody to talk to: no "out loud" buttons.
  const otherIsBot = !!other?.bot;
  const seated = !!mine;
  const playing = phase === "playing";
  const myTurnAsk = playing && view?.step === "ask" && view.turnId === me;
  const mustAnswer = playing && view?.step === "answer" && view.turnId === me;
  const gameOver = phase === "game_over";
  const roundOver = phase === "round_end";

  // ── sounds for what just happened
  const soundedSeq = useRef<number | null>(null);
  useEffect(() => {
    if (!view) return;
    if (soundedSeq.current === null) {
      soundedSeq.current = view.eventSeq; // first screen (reconnection): does not replay what already passed
      return;
    }
    if (view.eventSeq === soundedSeq.current) return;
    soundedSeq.current = view.eventSeq;
    for (const e of view.events) {
      if (e.t === "round") sfx.deal();
      else if (e.t === "ask") sfx.ask();
      else if (e.t === "answer") (e.answer === "yes" ? sfx.yes : e.answer === "no" ? sfx.no : sfx.unsure)();
      else if (e.t === "guess") (e.correct ? sfx.right : sfx.wrong)();
      else if (e.t === "miss") sfx.wrong();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventSeq]);

  useEffect(() => {
    if ((myTurnAsk || mustAnswer) && !document.hidden) sfx.yourTurn();
  }, [myTurnAsk, mustAnswer]);
  useTurnAlert(myTurnAsk || mustAnswer, mustAnswer ? "Responda a pergunta!" : "Sua vez!");

  const endSoundFor = useRef(0);
  useEffect(() => {
    if (!view || !gameOver || endSoundFor.current === view.gameNumber) return;
    endSoundFor.current = view.gameNumber;
    if (view.winnerId === me) sfx.win();
    else if (mine) sfx.lose();
  }, [view, gameOver, me, mine]);

  // ── server notices
  useEffect(() => {
    if (!session.error) return;
    setToast({ id: Date.now(), text: CARA_ERROR_LABEL[session.error] ?? "Ação não permitida." });
    setOptimistic({}); // the server refused something: show its truth
    session.clearError();
  }, [session]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast((cur) => (cur?.id === toast.id ? null : cur)), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Guess mode only lives during my turn.
  useEffect(() => {
    if (!myTurnAsk) {
      setGuessMode(false);
      setGuessPick(null);
    }
  }, [myTurnAsk]);

  // A new round: a clean field and no pending flips.
  const roundKey = `${view?.gameNumber}-${view?.roundNo}`;
  useEffect(() => {
    setOptimistic({});
    setQuestion("");
  }, [roundKey]);

  // Pending flips the server already confirmed leave the list.
  const serverDown = useMemo(() => new Set(view?.myDown ?? []), [view?.myDown]);
  useEffect(() => {
    setOptimistic((cur) => {
      const keys = Object.keys(cur);
      if (keys.length === 0) return cur;
      const left = Object.fromEntries(Object.entries(cur).filter(([id, down]) => serverDown.has(id) !== down));
      return Object.keys(left).length === keys.length ? cur : left;
    });
  }, [serverDown]);

  const down = useMemo(() => {
    const s = new Set(serverDown);
    for (const [id, d] of Object.entries(optimistic)) {
      if (d) s.add(id);
      else s.delete(id);
    }
    return s;
  }, [serverDown, optimistic]);

  const away = !!other && !other.connected && (playing || roundOver);
  const ticking = roundOver || away;
  const now = useNow(ticking, session.serverNow);

  if (!view) return null;

  const players = view.players;
  const spectator = !seated;
  const colorOf = (id: string) => playerColor(players, id);
  const nameOf = (id: string | null) => (id === me ? "Você" : (players.find((p) => p.id === id)?.name ?? "Alguém"));
  const pending: Question | undefined = view.questions.length > 0 && view.questions[view.questions.length - 1].answer === null ? view.questions[view.questions.length - 1] : undefined;
  const lastAnswered = [...view.questions].reverse().find((q) => q.answer !== null);
  const turnPlayer = players.find((p) => p.id === view.turnId);
  const mySecret = view.mySecret ? characterOf(view.mySecret) : null;
  const walkoverAt = other?.awaySince != null ? other.awaySince + TIMING.WALKOVER_MS : null;
  const canClaim = away && walkoverAt !== null && now >= walkoverAt;

  const flip = (id: string) => {
    if (!seated || !playing) return;
    sfx.unlock();
    sfx.flip();
    const next = !down.has(id);
    setOptimistic((cur) => ({ ...cur, [id]: next }));
    session.send({ type: "flip", characterId: id, down: next });
  };

  const sendQuestion = () => {
    const text = cleanQuestion(question);
    if (!myTurnAsk || !validQuestion(text)) return;
    sfx.unlock();
    session.send({ type: "ask", text });
    setQuestion("");
  };

  // Asked and answered outside the game (a call, in person): passes the turn. `seen` makes a double tap (or both
  // players tapping at once) pass only once.
  const sendAloud = () => {
    if (!seated || !playing || view.step !== "ask") return;
    sfx.unlock();
    session.send({ type: "aloud", seen: view.questions.length });
  };

  const sendAnswer = (a: Answer) => {
    if (!mustAnswer) return;
    sfx.unlock();
    session.send({ type: "answer", answer: a });
  };

  const confirmGuess = () => {
    if (!guessPick || !myTurnAsk) return;
    session.send({ type: "guess", characterId: guessPick });
    setGuessPick(null);
    setGuessMode(false);
  };

  // ── status line
  let statusText = "";
  let statusTone = "text-white";
  if (gameOver) statusText = `${nameOf(view.winnerId)} venceu a partida!`;
  else if (roundOver) {
    statusText = view.roundWinnerId === me ? "Você levou a rodada!" : `${nameOf(view.roundWinnerId)} levou a rodada`;
    statusTone = view.roundWinnerId === me ? "text-emerald-300" : spectator ? "text-white" : "text-red-300";
  } else if (guessMode) {
    statusText = "Clique no personagem que você acha que é";
    statusTone = "text-amber-300";
  } else if (myTurnAsk) {
    // with "Sim repete a vez", a Sim to my own question kept the turn with me
    const lastQ = view.questions[view.questions.length - 1];
    statusText = view.yesAgain && lastQ?.by === me && lastQ.answer === "yes" ? "Deu Sim: pergunte de novo ou chute" : "Sua vez: pergunte ou chute";
    statusTone = "text-yellow-300";
  } else if (mustAnswer) {
    statusText = `${other?.name ?? "O outro"} perguntou: responda!`;
    statusTone = "text-yellow-300";
  } else if (view.step === "answer") statusText = `Esperando ${nameOf(view.turnId)} responder…`;
  else if (turnPlayer) statusText = `Vez de ${turnPlayer.name} perguntar`;
  if (toast) {
    statusText = toast.text;
    statusTone = "text-red-300";
  }

  // ── what each card does and shows
  const secrets = view.secrets;
  const boardCards = view.board.map((id) => {
    const isMine = id === view.mySecret;
    const revealed = !!secrets && Object.values(secrets).includes(id);
    let mark: "mine" | "theirs" | null = null;
    if (isMine) mark = "mine";
    else if (revealed) mark = "theirs";
    const isDown = revealed ? false : down.has(id);
    let onClick: (() => void) | null = null;
    if (seated && playing) onClick = guessMode ? () => setGuessPick(id) : () => flip(id);
    return (
      <CharacterCard
        key={id}
        id={id}
        down={isDown}
        mark={mark}
        onClick={onClick}
        choosing={guessMode && !isDown}
        highlight={revealed}
        dim={!!secrets && !revealed}
      />
    );
  });

  return (
    <>
      <div className="relative flex min-h-0 flex-1 flex-col gap-1.5" onPointerDownCapture={() => sfx.unlock()} data-cara-phase={phase}>
        {/* top */}
        <header className="flex shrink-0 items-center gap-2 pr-11 sm:pr-14">
          <Button variant="secondary" size="sm" onClick={() => setConfirmLeave(true)} className="gap-1 bg-black/50 text-white hover:bg-black/70">
            <LogOut className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Sair</span>
          </Button>
          <span className="min-w-0 flex-1 truncate text-sm font-black tracking-wide text-white/90">
            <RoomTitle title={title} /> · {DECK_LABEL[view.deck]} · Rodada {view.roundNo} <span className="font-semibold text-white/60">(melhor de {view.bestOf}, chute {view.guessMode === "free" ? "livre" : "único"}
              {view.yesAgain ? ", Sim repete a vez" : ""})</span>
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
            {!spectator && (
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
        <div className="flex h-7 shrink-0 items-center justify-center">
          <AnimatePresence mode="wait">
            <motion.p
              key={statusText}
              className={`truncate text-sm font-black sm:text-base ${statusTone}`}
              initial={{ y: -8, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 8, opacity: 0 }}
              transition={{ duration: 0.18 }}
              data-cara-status=""
            >
              {statusText}
            </motion.p>
          </AnimatePresence>
        </div>

        <div className="cara-stage">
          <div className="cara-layout">
            {/* players + my character */}
            <div className="cara-top">
              <div className="cara-players">
                {players.map((p) => (
                  <PlayerTile
                    key={p.id}
                    player={p}
                    isMe={p.id === me}
                    color={colorOf(p.id)}
                    isTurn={playing && view.turnId === p.id}
                    action={playing && view.turnId === p.id ? (view.step === "answer" ? "respondendo" : "perguntando") : null}
                    needed={view.winsNeeded}
                    emojis={session.emojis.filter((e) => e.fromPlayerId === p.id)}
                  />
                ))}
              </div>
              {mySecret && (
                <div className="cara-secret" data-cara-secret={mySecret.id}>
                  <div className="cara-secret-card">
                    <CharacterCard id={mySecret.id} down={false} />
                  </div>
                  <div className="min-w-0 max-sm:hidden">
                    <p className="text-[0.65rem] font-black uppercase tracking-widest text-emerald-300">Seu personagem</p>
                    <p className="truncate text-base font-black leading-tight text-white">{mySecret.name}</p>
                    <CharacterFacts id={mySecret.id} />
                  </div>
                </div>
              )}
            </div>

            {/* board */}
            <div className="cara-boardbox">
              <div className="cara-grid" data-cara-board="">
                {boardCards}
              </div>
              <AnimatePresence>
                {roundOver && secrets && (
                  <RoundEnd
                    key={`end-${view.gameNumber}-${view.roundNo}`}
                    players={players}
                    me={me}
                    secrets={secrets}
                    winnerId={view.roundWinnerId}
                    guess={view.guess}
                    final={players.some((p) => p.wins >= view.winsNeeded)}
                    ready={view.ready}
                    seated={seated}
                    secondsLeft={Math.max(0, Math.ceil((view.nextAt - now) / 1000))}
                    onReady={() => session.send({ type: "ready" })}
                    colorOf={colorOf}
                  />
                )}
              </AnimatePresence>
            </div>

            {/* action + questions */}
            <div className="cara-panel">
              <div className="cara-action" data-cara-action="">
                {away && other && (
                  <div className="mb-2 rounded-lg border border-amber-400/30 bg-amber-500/10 p-2 text-center text-xs font-bold text-amber-200" data-cara-away="">
                    📡 {other.name} caiu da partida. Esperando voltar…
                    {seated && (
                      <div className="mt-1.5">
                        {canClaim ? (
                          <Button size="sm" className="bg-amber-500 font-bold text-black hover:bg-amber-400" onClick={() => session.send({ type: "claim_walkover" })} data-cara-claim="">
                            Encerrar e ficar com a vitória
                          </Button>
                        ) : (
                          walkoverAt !== null && <span className="font-semibold text-amber-200/80">Se não voltar em {Math.max(1, Math.ceil((walkoverAt - now) / 1000))}s, você pode encerrar com a vitória.</span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {!playing ? (
                  <p className="text-center text-sm font-bold text-zinc-300">{gameOver ? "Fim da partida." : "Fim da rodada. Os personagens estão revelados no tabuleiro."}</p>
                ) : spectator ? (
                  <SpectatorPanel pending={pending} nameOf={nameOf} turnName={turnPlayer?.name} step={view.step} />
                ) : mustAnswer && pending ? (
                  <div className="space-y-2" data-cara-answering="">
                    <QuestionBubble q={pending} who={nameOf(pending.by)} color={colorOf(pending.by)} big />
                    <div className="grid grid-cols-3 gap-2">
                      {(["yes", "no", "unsure"] as Answer[]).map((a) => (
                        <button key={a} onClick={() => sendAnswer(a)} data-cara-answer={a} className={`h-11 rounded-xl text-base font-black shadow transition-transform active:scale-95 ${ANSWER_STYLE[a]}`}>
                          {ANSWER_LABEL[a]}
                        </button>
                      ))}
                    </div>
                    {mySecret && <p className="text-center text-[0.7rem] font-semibold text-zinc-400">Responda pensando em {mySecret.name}, o seu personagem.</p>}
                  </div>
                ) : myTurnAsk ? (
                  guessMode ? (
                    <div className="space-y-2 text-center" data-cara-guessing="">
                      <p className="text-sm font-black text-amber-300">🎯 Clique no personagem de {other?.name ?? "o outro"}.</p>
                      <p className="text-xs font-semibold text-zinc-400">
                        {view.guessMode === "free" ? "Acertou, leva a rodada. Errou, a vez passa pro outro." : "Acertou, leva a rodada. Errou, a rodada vai pro outro."}
                      </p>
                      <Button size="sm" variant="secondary" onClick={() => setGuessMode(false)} className="gap-1">
                        <X className="h-3.5 w-3.5" /> Cancelar chute
                      </Button>
                    </div>
                  ) : (
                    <form
                      className="space-y-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        sendQuestion();
                      }}
                      data-cara-asking=""
                    >
                      <div className="flex gap-2">
                        <input
                          autoFocus
                          value={question}
                          onChange={(e) => setQuestion(e.target.value.slice(0, MAX_QUESTION_CHARS))}
                          maxLength={MAX_QUESTION_CHARS}
                          placeholder="Pergunta de sim ou não…"
                          aria-label="Sua pergunta"
                          data-cara-ask-input=""
                          autoComplete="off"
                          className="h-10 min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950/70 px-3 text-sm text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                        />
                        <Button type="submit" disabled={!validQuestion(cleanQuestion(question))} className="h-10 gap-1 bg-rose-600 font-bold text-white hover:bg-rose-700" data-cara-ask-submit="">
                          <Send className="h-4 w-4" /> <span className="max-sm:hidden">Perguntar</span>
                        </Button>
                      </div>
                      <div className="cara-chips">
                        {QUESTION_IDEAS[view.deck].map((s) => (
                          <button key={s} type="button" onClick={() => setQuestion(s)} className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[0.7rem] font-semibold text-zinc-300 hover:bg-white/10">
                            {s}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Button type="button" size="sm" onClick={() => setGuessMode(true)} className="gap-1.5 bg-amber-500 font-bold text-black hover:bg-amber-400" data-cara-guess-open="">
                            <Target className="h-3.5 w-3.5" /> Chutar quem é
                          </Button>
                          {!otherIsBot && (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={sendAloud}
                              title="Perguntou numa chamada ou pessoalmente? Passa a vez sem digitar."
                              className="gap-1.5 font-bold"
                              data-cara-aloud-asked=""
                            >
                              <Mic className="h-3.5 w-3.5" /> Perguntei por voz
                            </Button>
                          )}
                        </div>
                        <FlipTools down={down.size} onReset={() => session.send({ type: "reset_flips" })} />
                      </div>
                    </form>
                  )
                ) : (
                  <div className="space-y-2 text-center" data-cara-waiting="">
                    {view.step === "answer" && pending ? (
                      <>
                        <QuestionBubble q={pending} who={nameOf(pending.by)} color={colorOf(pending.by)} />
                        <p className="text-sm font-bold text-zinc-300">Esperando {other?.name ?? "o outro"} responder…</p>
                      </>
                    ) : (
                      <>
                        <p className="text-sm font-bold text-zinc-300">
                          <motion.span animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 1.6, repeat: Infinity }}>
                            💭
                          </motion.span>{" "}
                          {other?.name ?? "O outro"} vai perguntar…
                        </p>
                        {!otherIsBot && (
                          <>
                            <Button onClick={sendAloud} className="h-10 w-full gap-1.5 bg-emerald-500 font-black text-black hover:bg-emerald-400" data-cara-aloud-answered="">
                              <Mic className="h-4 w-4" /> Respondi, minha vez
                            </Button>
                            <p className="text-[0.7rem] font-semibold text-zinc-400">Perguntou por voz (chamada ou pessoalmente)? Responda por lá e toque aqui.</p>
                          </>
                        )}
                      </>
                    )}
                    <div className="flex items-center justify-center">
                      <FlipTools down={down.size} onReset={() => session.send({ type: "reset_flips" })} />
                    </div>
                  </div>
                )}

                {/* narrow screens: the latest answer and the button for the whole list */}
                <div className="cara-log-button mt-2 flex items-center gap-2">
                  {lastAnswered ? (
                    <div className="min-w-0 flex-1">
                      <QuestionBubble q={lastAnswered} who={nameOf(lastAnswered.by)} color={colorOf(lastAnswered.by)} compact />
                    </div>
                  ) : (
                    <p className="min-w-0 flex-1 text-xs text-zinc-500">Nenhuma resposta ainda nesta rodada.</p>
                  )}
                  <button onClick={() => setShowLog(true)} className="flex shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2 py-1.5 text-xs font-bold text-white hover:bg-white/15" data-cara-log-open="">
                    <ListChecks className="h-3.5 w-3.5" /> Perguntas ({view.questions.length})
                  </button>
                </div>
              </div>

              {/* wide screens: every question of the round */}
              <div className="cara-log-wide">
                <p className="mb-1 flex items-center gap-1 text-[0.65rem] font-black uppercase tracking-widest text-white/50">
                  <ListChecks className="h-3 w-3" /> Perguntas da rodada
                </p>
                <QuestionLog questions={view.questions} nameOf={nameOf} colorOf={colorOf} />
              </div>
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
              exit={{ opacity: 0, y: -6, transition: { duration: 0.15 } }}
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

      {/* confirm the guess */}
      <AnimatePresence>
        {guessPick && (
          <motion.div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            onClick={() => setGuessPick(null)}
          >
            <motion.div className="w-full max-w-xs rounded-2xl border border-amber-400/40 bg-zinc-900 p-5 text-center shadow-2xl" initial={{ scale: 0.9 }} animate={{ scale: 1 }} onClick={(e) => e.stopPropagation()} data-cara-guess-dialog="">
              <p className="mb-3 text-lg font-black text-white">Chutar {characterOf(guessPick)?.name}?</p>
              <div className="mx-auto mb-3 w-32">
                <div className="cara-big-card">
                  <CharacterCard id={guessPick} down={false} />
                </div>
              </div>
              <p className="mb-4 text-sm text-zinc-400">
                {view.guessMode === "free" ? `Se errar, a vez passa pra ${other?.name ?? "o outro"}.` : `Se errar, a rodada vai pra ${other?.name ?? "o outro"}.`}
              </p>
              <div className="flex gap-2">
                <Button variant="secondary" className="flex-1" onClick={() => setGuessPick(null)}>
                  Voltar
                </Button>
                <Button className="flex-1 bg-amber-500 font-bold text-black hover:bg-amber-400" onClick={confirmGuess} data-cara-guess-confirm="">
                  Chutar!
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* every question (narrow screens) */}
      <AnimatePresence>
        {showLog && (
          <motion.div
            className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-3 sm:items-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            onClick={() => setShowLog(false)}
          >
            <motion.div className="flex max-h-[80dvh] w-full max-w-md flex-col rounded-2xl border border-zinc-800 bg-zinc-900 p-4 shadow-2xl" initial={{ y: 30 }} animate={{ y: 0 }} onClick={(e) => e.stopPropagation()} data-cara-log="">
              <div className="mb-2 flex items-center justify-between">
                <p className="font-black text-white">Perguntas da rodada {view.roundNo}</p>
                <button onClick={() => setShowLog(false)} aria-label="Fechar" className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <QuestionLog questions={view.questions} nameOf={nameOf} colorOf={colorOf} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* end of match */}
      <AnimatePresence>
        {gameOver && view.standings && (
          <GameOverPanel
            key="game-over"
            headline={{
              ...resultHeadline(
                view.standings.map((s) => ({ id: s.playerId, name: s.name })),
                view.winnerId,
                seated ? me : null
              ),
              ...(view.walkover ? { subtitle: view.winnerId === me ? "O outro jogador saiu da partida (W.O.)" : "Vitória por W.O." } : {}),
            }}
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

      <AnimatePresence>{showRules && <CaraRulesDialog onClose={() => setShowRules(false)} />}</AnimatePresence>

      <AnimatePresence>
        {confirmLeave && (
          <motion.div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            onClick={() => setConfirmLeave(false)}
          >
            <motion.div className="w-full max-w-xs rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-center shadow-2xl" initial={{ scale: 0.9 }} animate={{ scale: 1 }} onClick={(e) => e.stopPropagation()}>
              <p className="mb-1 text-lg font-black text-white">Sair da partida?</p>
              <p className="mb-4 text-sm text-zinc-400">
                {spectator ? "Você deixa de assistir a esta sala." : "A partida fica esperando você voltar. Se demorar mais de 1 minuto, o outro pode encerrar e ficar com a vitória."}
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

// ── pieces ───────────────────────────────────────────────────────────────

/** Types (Pokémon) or series (anime) of a character, as small chips. */
function CharacterFacts({ id }: { id: string }) {
  const c = characterOf(id);
  if (!c) return null;
  if (c.types) {
    return (
      <p className="mt-0.5 flex flex-wrap items-center gap-1 text-[0.65rem] font-bold text-zinc-400">
        {c.dex && <span>{dexLabel(c.dex)}</span>}
        {c.types.map((t) => (
          <span key={t} className="rounded-full px-1.5 text-white" style={{ background: POKEMON_TYPES[t].color }}>
            {POKEMON_TYPES[t].label}
          </span>
        ))}
      </p>
    );
  }
  if (c.series) {
    const s = SERIES[c.series];
    return (
      <p className="mt-0.5 text-[0.65rem] font-bold" style={{ color: s.color }}>
        {s.emoji} {s.label}
      </p>
    );
  }
  return null;
}

function FlipTools({ down, onReset }: { down: number; onReset: () => void }) {
  if (down === 0) return <span className="text-[0.7rem] font-semibold text-zinc-500">Clique nas cartas pra virar quem não combina.</span>;
  return (
    <button type="button" onClick={onReset} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[0.7rem] font-bold text-zinc-400 hover:bg-white/10 hover:text-white" data-cara-reset="">
      <RotateCcw className="h-3 w-3" /> Desvirar todas ({down})
    </button>
  );
}

function AnswerPill({ answer }: { answer: QuestionResult | null }) {
  if (!answer) return <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[0.65rem] font-black text-zinc-300">…</span>;
  if (answer === "aloud") return <span className="shrink-0 rounded-full bg-sky-500/20 px-2 py-0.5 text-[0.65rem] font-black uppercase text-sky-200">🎙️ por voz</span>;
  if (answer === "miss") return <span className="shrink-0 rounded-full bg-orange-500/25 px-2 py-0.5 text-[0.65rem] font-black uppercase text-orange-200">💨 errou</span>;
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[0.65rem] font-black uppercase ${ANSWER_STYLE[answer]}`}>{ANSWER_LABEL[answer]}</span>;
}

/** What a log entry says: the question, "pergunta por voz", or the character a missed guess named. */
function QuestionText({ q }: { q: Question }) {
  if (q.answer === "aloud") return <span className="italic text-zinc-400">pergunta por voz</span>;
  if (q.answer === "miss") return <span className="text-orange-200">chutou {characterOf(q.characterId ?? "")?.name ?? "?"}</span>;
  return <>{q.text}</>;
}

function QuestionBubble({ q, who, color, big = false, compact = false }: { q: Question; who: string; color: string; big?: boolean; compact?: boolean }) {
  return (
    <div className={`flex items-center gap-2 rounded-xl bg-white/5 ${compact ? "px-2 py-1" : "px-3 py-2"}`} style={{ borderLeft: `3px solid ${color}` }} data-cara-question="">
      <div className="min-w-0 flex-1">
        {!compact && <p className="text-[0.65rem] font-black uppercase tracking-wide text-zinc-400">{who} perguntou</p>}
        <p className={`${big ? "text-lg" : compact ? "truncate text-xs" : "text-sm"} font-bold text-white`}>
          {compact && <span className="text-zinc-400">{who}: </span>}
          <QuestionText q={q} />
        </p>
      </div>
      <AnswerPill answer={q.answer} />
    </div>
  );
}

function QuestionLog({ questions, nameOf, colorOf }: { questions: Question[]; nameOf: (id: string) => string; colorOf: (id: string) => string }) {
  // Scrolls only the list itself to the newest question (scrollIntoView would also move the page).
  const list = useRef<HTMLDivElement>(null);
  const lastAnswer = questions[questions.length - 1]?.answer;
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [questions.length, lastAnswer]);
  if (questions.length === 0) return <p className="py-2 text-center text-xs text-zinc-500">Nenhuma pergunta ainda.</p>;
  return (
    <div ref={list} className="cara-log-list" data-cara-questions={questions.length}>
      {questions.map((q, i) => (
        <div key={i} className="flex items-center gap-2 rounded-lg bg-black/40 px-2 py-1.5" style={{ borderLeft: `3px solid ${colorOf(q.by)}` }}>
          <p className="min-w-0 flex-1 text-xs font-semibold leading-snug text-zinc-200">
            <span className="font-black text-white">{nameOf(q.by)}:</span> <QuestionText q={q} />
          </p>
          <AnswerPill answer={q.answer} />
        </div>
      ))}
    </div>
  );
}

function SpectatorPanel({ pending, nameOf, turnName, step }: { pending?: Question; nameOf: (id: string) => string; turnName?: string; step: "ask" | "answer" | null }) {
  return (
    <div className="space-y-2 text-center">
      {step === "answer" && pending ? <QuestionBubble q={pending} who={nameOf(pending.by)} color="#a1a1aa" /> : <p className="text-sm font-bold text-zinc-300">{turnName ? `${turnName} vai perguntar…` : ""}</p>}
      <p className="text-xs text-zinc-500">Você está assistindo. Os personagens aparecem no fim da rodada.</p>
    </div>
  );
}

function PlayerTile({
  player,
  isMe,
  color,
  isTurn,
  action,
  needed,
  emojis,
}: {
  player: CaraPlayerView;
  isMe: boolean;
  color: string;
  isTurn: boolean;
  action: string | null;
  needed: number;
  emojis: { id: string; emoji: string }[];
}) {
  const away = !player.connected;
  return (
    <motion.div
      data-cara-tile={player.id}
      data-turn={isTurn ? "true" : "false"}
      className="cara-tile relative rounded-xl border bg-black/70"
      style={{
        borderTopColor: isTurn ? "#facc15" : "rgba(255,255,255,0.12)",
        borderRightColor: isTurn ? "#facc15" : "rgba(255,255,255,0.12)",
        borderBottomColor: isTurn ? "#facc15" : "rgba(255,255,255,0.12)",
        borderLeftColor: color,
        borderLeftWidth: 4,
        boxShadow: isTurn ? "0 0 0 2px rgba(250,204,21,0.55), 0 0 18px rgba(250,204,21,0.35)" : undefined,
        opacity: away ? 0.55 : 1,
      }}
      animate={isTurn ? { scale: 1.02 } : { scale: 1 }}
      transition={{ duration: 0.2 }}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <PlayerAvatar avatarUrl={player.avatarUrl} name={player.name} className="h-7 w-7 shrink-0 text-[0.6rem]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.75rem] font-bold leading-tight text-white">
            {player.name}
            {isMe && <span className="ml-1 text-[0.6rem] font-semibold text-zinc-400">(você)</span>}
          </p>
          <p className="truncate text-[0.62rem] leading-tight text-zinc-400" data-cara-standing={player.standing}>
            {away ? "desconectado" : action ? <span className="font-bold text-yellow-300">{action}…</span> : `${player.standing} de pé`}
          </p>
        </div>
        <span className="flex shrink-0 gap-0.5" data-cara-wins={player.wins} aria-label={`${player.wins} de ${needed} rodadas`}>
          {Array.from({ length: needed }, (_, i) => (
            <span key={i} className={`h-2.5 w-2.5 rounded-full ${i < player.wins ? "bg-yellow-400" : "bg-white/15"}`} />
          ))}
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

function RoundEnd({
  players,
  me,
  secrets,
  winnerId,
  guess,
  final,
  ready,
  seated,
  secondsLeft,
  onReady,
  colorOf,
}: {
  players: CaraPlayerView[];
  me: string;
  secrets: Record<string, string>;
  winnerId: string | null;
  guess: { by: string; characterId: string; correct: boolean } | null;
  final: boolean;
  ready: string[];
  seated: boolean;
  secondsLeft: number;
  onReady: () => void;
  colorOf: (id: string) => string;
}) {
  const nameOf = (id: string | null) => (id === me ? "Você" : (players.find((p) => p.id === id)?.name ?? "Alguém"));
  const guessed = guess ? characterOf(guess.characterId) : null;
  const iAmReady = ready.includes(me);
  return (
    <motion.div
      className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto rounded-2xl bg-black/70 p-2 backdrop-blur-[2px]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      data-cara-roundend={winnerId ?? ""}
    >
      <motion.div className="w-full max-w-md rounded-2xl border border-white/15 bg-zinc-900/95 p-4 text-center shadow-2xl" initial={{ scale: 0.85, y: 20 }} animate={{ scale: 1, y: 0 }}>
        <p className={`text-xl font-black ${winnerId === me ? "text-emerald-300" : seated ? "text-red-300" : "text-white"}`}>
          {winnerId === me ? "Você levou a rodada!" : `${nameOf(winnerId)} levou a rodada`}
        </p>
        {guess && guessed && (
          <p className="mt-0.5 text-sm font-semibold text-zinc-300">
            {nameOf(guess.by)} chutou {guessed.name} e {guess.correct ? "acertou 🎯" : "errou 💥"}
          </p>
        )}
        <div className="my-3 flex justify-center gap-4">
          {players.map((p) => {
            const c = characterOf(secrets[p.id]);
            return (
              <div key={p.id} className="flex w-28 flex-col items-center gap-1">
                <p className="w-full truncate text-xs font-black" style={{ color: colorOf(p.id) }}>
                  {p.id === me ? "Você tinha" : `${p.name} tinha`}
                </p>
                <div className="cara-big-card w-full">{c && <CharacterCard id={c.id} down={false} highlight={p.id === winnerId} />}</div>
                <p className="text-xs font-bold text-zinc-400">
                  {p.wins} {p.wins === 1 ? "rodada" : "rodadas"}
                </p>
              </div>
            );
          })}
        </div>
        {seated ? (
          <Button onClick={onReady} disabled={iAmReady} className="h-10 w-full bg-white font-bold text-black hover:bg-zinc-200" data-cara-ready="">
            {iAmReady ? `Esperando o outro… (${secondsLeft}s)` : `${final ? "Ver resultado" : "Próxima rodada"} (${secondsLeft}s)`}
          </Button>
        ) : (
          <p className="text-xs font-semibold text-zinc-400">{final ? "Fim da partida" : "Próxima rodada"} em {secondsLeft}s</p>
        )}
      </motion.div>
    </motion.div>
  );
}

