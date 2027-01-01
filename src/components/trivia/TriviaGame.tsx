"use client";

import "./trivia.css";
import { type CSSProperties, useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Check, X } from "lucide-react";
import { GameFrame, type MatchEnd, type StatusTone, useEventSounds } from "@/components/roomkit/GameFrame";
import { TimeBar, useTimeLeft } from "@/components/roomkit/TimeBar";
import type { SeatSession } from "@/components/roomkit/useSeatSession";
import type { ResultHeadline } from "@/lib/gameResult";
import { playerColor } from "@/lib/playerColors";
import { LETTERS, THEME, isLastQuestion } from "@/lib/trivia/config";
import type { TriviaClientMessage, TriviaView } from "@/lib/trivia/engine";
import { TRIVIA_ERROR_LABEL, drawLabel, myChips, resultLabel, secondsLabel, standingLine } from "@/lib/trivia/feed";
import { People, Ranking } from "./Scoreboard";
import { Face, OPTION_COLOR, OptionBadge } from "./badges";
import { places } from "./places";
import { TRIVIA_RULES } from "./rules";
import { sfx } from "./sfx";

export type TriviaSession = SeatSession<TriviaView, TriviaClientMessage>;

/** If the server doesn't confirm my answer by then (a dropped connection), I can choose again. */
const CONFIRM_MS = 3000;
const LEVEL_LABEL = { 1: "Fácil", 2: "Média", 3: "Difícil" } as const;

export default function TriviaGame({ session, onExit, title }: { session: TriviaSession; onExit: () => void; title: string }) {
  const { view, me, serverNow, send } = session;
  const [picked, setPicked] = useState<{ of: string; option: number } | null>(null);

  useEventSounds(view, (v) => {
    if (v.phase === "ready") return sfx.curtain();
    if (v.phase !== "reveal") return;
    const mine = v.players.find((p) => p.id === me);
    if (!mine) sfx.reveal();
    else if (mine.gain > 0) sfx.right();
    else sfx.wrong();
  });

  const mine = view?.players.find((p) => p.id === me);
  const asking = view?.phase === "question";
  const of = `${view?.gameNumber}:${view?.no}`;
  // My choice shows (and locks) at once, before the server says it got it.
  const choice = mine?.choice ?? (asking && picked?.of === of ? picked.option : null);
  const canAnswer = !!asking && !!mine && choice === null;
  const no = view?.no ?? 0;

  const pick = useCallback(
    (option: number) => {
      if (!canAnswer) return;
      setPicked({ of, option });
      sfx.lock();
      navigator.vibrate?.(20);
      send({ type: "answer", no, option });
    },
    [canAnswer, of, no, send]
  );
  useEffect(() => {
    if (!picked) return;
    const t = setTimeout(() => setPicked(null), CONFIRM_MS);
    return () => clearTimeout(t);
  }, [picked]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement | null)?.closest?.("input, textarea, [role=dialog]")) return;
      const key = e.key.toUpperCase();
      const option = "1234".includes(key) ? "1234".indexOf(key) : LETTERS.indexOf(key as (typeof LETTERS)[number]);
      if (key.length === 1 && option >= 0) pick(option);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pick]);

  if (!view) return null;
  const { phase, question } = view;
  const over = phase === "game_over";
  const revealed = view.right !== null;
  const missing = view.players.filter((p) => p.connected && !p.answered).length;

  let status: { text: string; tone?: StatusTone };
  if (over) status = { text: "Fim de jogo!" };
  else if (phase === "ready") status = { text: isLastQuestion(view) ? "Última pergunta: vale o dobro!" : "Prepare-se!" };
  else if (canAnswer) status = { text: "Qual é a resposta?", tone: "me" };
  else if (asking) status = { text: missing === 0 ? "Todos responderam!" : missing === 1 ? "Falta 1 pessoa responder" : `Faltam ${missing} pessoas responderem` };
  else if (phase === "ranking") status = { text: view.count - view.no === 1 ? "Falta 1 pergunta" : `Faltam ${view.count - view.no} perguntas` };
  else if (!mine) status = { text: `A certa era a ${LETTERS[view.right!]}` };
  else if (mine.gain > 0) status = { text: "Resposta certa!", tone: "good" };
  else status = { text: mine.choice === null ? "O tempo acabou" : "Não foi dessa vez", tone: "bad" };

  return (
    <GameFrame
      game="trivia"
      session={session}
      title={title}
      onExit={onExit}
      status={status}
      myTurn={canAnswer && "Valendo: responda!"}
      rules={TRIVIA_RULES}
      errorLabels={TRIVIA_ERROR_LABEL}
      end={over ? matchEnd(view, me) : null}
      leaveText="As perguntas continuam sem você, e as que passarem ficam sem pontos. Dá pra voltar pelo mesmo link."
      sfx={sfx}
    >
      <div className="tv" data-trivia={phase} data-no={view.no} data-right={view.right ?? undefined}>
        <section className="tv-main">
          <TopLine view={view} />
          {phase === "ready" ? (
            <GetReady key={view.no} view={view} serverNow={serverNow} />
          ) : phase === "ranking" ? (
            <Ranking key={view.no} view={view} me={me} session={session} />
          ) : (
            question && (
              <>
                <motion.div key={`q${view.no}`} className="tv-panel" initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.25 }}>
                  <h2 data-trivia-question="">{question.text}</h2>
                </motion.div>
                <div className="tv-options">
                  {question.options.map((text, i) => {
                    const who = revealed ? view.players.filter((p) => p.choice === i) : [];
                    const state = revealed ? (i === view.right ? "is-right" : choice === i ? "is-wrong" : "is-out") : choice === i ? "is-picked" : choice !== null ? "is-idle" : "";
                    return (
                      <button
                        key={`${view.no}:${i}`}
                        type="button"
                        className={`tv-option ${state}`}
                        style={{ "--tv-color": OPTION_COLOR[i] } as CSSProperties}
                        // not `disabled`: a locked option must still read well, and the pick guards itself
                        aria-disabled={!canAnswer}
                        aria-pressed={choice === i}
                        onClick={() => pick(i)}
                        data-option={i}
                        data-state={state.replace("is-", "") || "open"}
                      >
                        <OptionBadge option={i} />
                        <span className="tv-text">
                          <span>{text}</span>
                          {who.length > 0 && (
                            <span className="tv-pickers">
                              {who.map((p) => (
                                <span key={p.id} title={p.name} data-picker={p.id} style={{ borderColor: playerColor(view.players, p.id) }}>
                                  <Face player={p} className="h-4 w-4 text-[0.6rem]" />
                                  <span className="tv-name">{p.id === me ? "Você" : p.name}</span>
                                </span>
                              ))}
                            </span>
                          )}
                        </span>
                        {revealed && i === view.right && <Check className="tv-mark" strokeWidth={4} aria-label="Resposta certa" />}
                        {revealed && i !== view.right && choice === i && <X className="tv-mark" strokeWidth={4} aria-label="Sua resposta" />}
                      </button>
                    );
                  })}
                </div>
              </>
            )
          )}
          <BottomLine view={view} session={session} mine={mine} waitingForMe={canAnswer} />
        </section>
        {phase !== "ranking" && <People view={view} me={me} session={session} />}
      </div>
    </GameFrame>
  );
}

function TopLine({ view }: { view: TriviaView }) {
  if (!view.theme || !view.difficulty) return null;
  const { label, emoji, color } = THEME[view.theme];
  return (
    <div className="tv-top">
      <span className="tv-count" data-trivia-count="">
        {view.no}<small>/{view.count}</small>
      </span>
      <span className="tv-theme" style={{ borderColor: color, color }}>
        {emoji} <span className="truncate">{label}</span>
      </span>
      <span className="tv-level" title={`Pergunta ${LEVEL_LABEL[view.difficulty].toLowerCase()}`} aria-label={`Dificuldade: ${LEVEL_LABEL[view.difficulty]}`}>
        {[1, 2, 3].map((n) => (
          <i key={n} className={n <= view.difficulty! ? "is-on" : ""} />
        ))}
      </span>
      {isLastQuestion(view) && (
        <span className="tv-double" data-trivia-double="">
          Vale o dobro
        </span>
      )}
    </div>
  );
}

function GetReady({ view, serverNow }: { view: TriviaView; serverNow: () => number }) {
  const left = Math.ceil(useTimeLeft(view.deadline, serverNow) / 1000);
  const { label, emoji } = THEME[view.theme!];
  return (
    <div className="tv-ready">
      <motion.span className="tv-ready-emoji" initial={{ scale: 0.3, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 240, damping: 14 }}>
        {emoji}
      </motion.span>
      <p className="tv-ready-kicker">{isLastQuestion(view) ? "Última pergunta" : `Pergunta ${view.no} de ${view.count}`}</p>
      <h2>{label}</h2>
      {isLastQuestion(view) && <p className="tv-ready-double">Vale o dobro dos pontos!</p>}
      <motion.b key={left} initial={{ scale: 1.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.2 }}>
        {Math.max(1, left)}
      </motion.b>
    </div>
  );
}

/** Always the same height, so that nothing jumps between the question and the answer: the time, then what I got. */
function BottomLine({ view, session, mine, waitingForMe }: { view: TriviaView; session: TriviaSession; mine?: TriviaView["players"][number]; waitingForMe: boolean }) {
  if (view.phase === "question") return <div className="tv-bottom"><TimeBar className="w-full" deadline={view.deadline} totalMs={view.seconds * 1000} serverNow={session.serverNow} ticking={waitingForMe} /></div>;
  if (view.phase !== "reveal" && view.phase !== "ranking") return <div className="tv-bottom" />;
  const people = view.players.filter((p) => !p.bot && p.connected);
  const ready = people.filter((p) => p.ready).length;
  return (
    <div className="tv-bottom">
      {mine && view.phase === "reveal" && (
        <motion.p key={view.no} className={`tv-result ${mine.gain > 0 ? "is-good" : "is-bad"}`} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 300, damping: 16 }} data-trivia-gain={mine.gain}>
          {mine.gain > 0 ? `+${mine.gain.toLocaleString("pt-BR")}` : "+0"}
          {mine.ms !== null && <small>em {secondsLabel(mine.ms)}</small>}
        </motion.p>
      )}
      {mine && (
        <button type="button" className="tv-next" disabled={mine.ready} onClick={() => session.send({ type: "next", no: view.no })} data-trivia-next="">
          {mine.ready ? "Esperando" : "Continuar"}
          {people.length > 1 && (
            <span className="tabular-nums">
              {ready}/{people.length}
            </span>
          )}
        </button>
      )}
    </div>
  );
}

function matchEnd(view: TriviaView, me: string): MatchEnd | null {
  const standings = view.standings;
  if (!standings) return null;
  const draw = drawLabel(standings);
  const place = new Map(places(view.players.map((p) => ({ ...p, gain: 0 }))).map((x) => [x.player.id, x.place]));
  const mine = standings.find((s) => s.playerId === me);
  let headline: ResultHeadline | undefined;
  if (draw) {
    const shared = mine && mine.score > 0 && place.get(me) === 1;
    headline = { tone: !mine ? "spectator" : shared ? "win" : "lose", kicker: "Fim de jogo", title: shared ? "Você empatou em 1º!" : mine && mine.score > 0 ? `Você ficou em ${place.get(me)}º lugar` : "Empate!", subtitle: draw };
  }
  return {
    rows: standings.map((s) => ({ id: s.playerId, name: s.name, rank: place.get(s.playerId), color: playerColor(view.players, s.playerId), detail: resultLabel(s), stats: standingLine(s, view.count).replace(/ s$/, "\u00a0s") })),
    chips: myChips(mine, view.count),
    headline,
  };
}
