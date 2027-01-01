"use client";

import "./botao.css";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { FeedList } from "@/components/feed/EventFeed";
import { GameFrame, type MatchEnd, Reactions, type StatusTone } from "@/components/roomkit/GameFrame";
import { TimeBar } from "@/components/roomkit/TimeBar";
import type { SeatSession } from "@/components/roomkit/useSeatSession";
import { type BotaoClientMessage, type BotaoView, MAX_TOUCHES, TIMING, playerOfSide, turnsLeft } from "@/lib/botao/engine";
import { BOTAO_ERROR_LABEL, SIDE_COLOR, botaoLines, myChips, resultLabel, standingLine } from "@/lib/botao/feed";
import type { Scene } from "@/lib/botao/film";
import { type SideId, sideOfButton } from "@/lib/botao/physics";
import { Pitch, type PitchHandle } from "./Pitch";
import { BOTAO_RULES } from "./rules";
import { sfx } from "./sfx";
import { usePlayback } from "./usePlayback";

export type BotaoSession = SeatSession<BotaoView, BotaoClientMessage>;

/** From here on the turns left are on the screen. */
const SHOW_TURNS = 12;
/** If the server says nothing after a flick (refused, connection down), the buttons come back. */
const SENT_MS = 1500;

export default function BotaoGame({ session, onExit, title }: { session: BotaoSession; onExit: () => void; title: string }) {
  if (!session.view) return null;
  return <Match session={session} view={session.view} onExit={onExit} title={title} />;
}

function Match({ session, view, onExit, title }: { session: BotaoSession; view: BotaoView; onExit: () => void; title: string }) {
  const { me } = session;
  const pitch = useRef<PitchHandle>(null);
  const draw = useCallback((scene: Scene) => pitch.current?.draw(scene), []);
  const { moving, cheer } = usePlayback(view, session.serverNow, draw);
  const [sent, setSent] = useState<number | null>(null);
  useEffect(() => {
    if (sent === null) return;
    const t = setTimeout(() => setSent(null), SENT_MS);
    return () => clearTimeout(t);
  }, [sent]);

  const mine = view.players.find((p) => p.id === me);
  const side = mine?.side ?? "home";
  const playing = view.phase === "playing";
  const turnPlayer = playerOfSide(view, view.turn);
  const myTurn = playing && !moving && turnPlayer?.id === me;
  const canFlick = myTurn && sent !== view.eventSeq;
  const flicker = view.replay ? playerOfSide(view, sideOfButton(view.replay.flick.button)) : undefined;
  const nameOf = (id: string | undefined) => (id === me ? "Você" : (view.players.find((p) => p.id === id)?.name ?? "Alguém"));

  // Until the ball goes in on the screen, nobody hears about it.
  const goal = view.events.find((e) => e.t === "goal");
  const secret = moving && !cheer;
  const goalsOf = (p: BotaoView["players"][number]) => p.goals - (secret && goal?.p === p.id ? 1 : 0);
  const held = moving ? botaoLines(view, me).length : 0;
  const feed = held > 0 ? session.feed.slice(0, -held) : session.feed;

  const golden = playing && turnsLeft(view) === 0;
  const left = turnsLeft(view);
  let status: { text: string; tone?: StatusTone };
  if (cheer && goal) {
    const text = goal.own ? `Gol contra! Ponto pra ${goal.p === me ? "você" : nameOf(goal.p)}` : `GOL! ${nameOf(goal.p)} marcou!`;
    status = { text, tone: !mine ? "info" : goal.p === me ? "good" : "bad" };
  } else if (moving) status = { text: flicker?.id === me ? "Lá vai…" : `${flicker?.name ?? "Alguém"} jogou…`, tone: "info" };
  else if (view.phase === "game_over") status = { text: view.winnerId ? `${nameOf(view.winnerId)} venceu!` : "Empate!", tone: "info" };
  else if (myTurn) status = { text: view.touches > 0 ? "Tocou na bola! Jogue de novo" : "Sua vez: puxe um botão pra trás e solte", tone: "me" };
  else status = { text: `Vez de ${turnPlayer?.name ?? "alguém"}${view.touches > 0 ? ", de novo" : ""}`, tone: "info" };

  const over = view.phase === "game_over" && !moving && view.standings;
  const draw0 = view.phase === "game_over" && view.winnerId === null;
  const end: MatchEnd | null = over
    ? {
        rows: over.map((s, i) => ({
          id: s.playerId,
          name: s.name,
          color: SIDE_COLOR[view.players.find((p) => p.id === s.playerId)?.side ?? "home"],
          detail: resultLabel(s),
          stats: standingLine(s),
          rank: draw0 ? 1 : i + 1,
        })),
        chips: myChips(over.find((s) => s.playerId === me)),
        headline: draw0 ? { tone: "spectator", kicker: "Fim de jogo", title: "Empate!", subtitle: "Nem o gol de ouro resolveu" } : undefined,
      }
    : null;

  const card = (s: SideId) => {
    const p = playerOfSide(view, s);
    if (!p) return null;
    const active = playing && !moving && view.turn === s;
    return (
      <div className={`botao-card ${active ? "is-active" : ""}`} style={{ "--side": SIDE_COLOR[s] } as React.CSSProperties} data-botao-card={s}>
        <Reactions session={session} of={p.id} />
        <span className="botao-dot" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-black text-white">
            {p.name}
            {p.id === me && <span className="ml-1 text-xs font-semibold text-zinc-300">(você)</span>}
          </p>
          <p className="flex h-3 items-center gap-1" aria-label={active ? `${MAX_TOUCHES - view.touches} toques` : undefined} data-botao-touches={active ? MAX_TOUCHES - view.touches : ""}>
            {active && Array.from({ length: MAX_TOUCHES }, (_, i) => <span key={i} className={`botao-pip ${i < MAX_TOUCHES - view.touches ? "is-on" : ""}`} />)}
            {!p.connected && !p.bot && <span className="text-[0.65rem] font-bold text-red-300">fora do ar</span>}
          </p>
        </div>
        <motion.span key={goalsOf(p)} className="botao-goals" initial={{ scale: 1.7 }} animate={{ scale: 1 }} data-botao-goals={goalsOf(p)}>
          {goalsOf(p)}
        </motion.span>
      </div>
    );
  };

  return (
    <GameFrame
      game="botao"
      session={{ ...session, feed }}
      title={title}
      onExit={onExit}
      status={status}
      myTurn={myTurn && "Sua vez no botão!"}
      rules={BOTAO_RULES}
      errorLabels={BOTAO_ERROR_LABEL}
      end={end}
      leaveText="Enquanto você estiver fora, a sua vez é pulada. Dá pra voltar pelo mesmo link."
      sfx={sfx}
    >
      <div className="botao-layout" data-moving={moving}>
        <div className="botao-score">
          {/* mine first: it is the one at the left (or at the bottom) of the pitch */}
          {card(side)}
          <div className="botao-info">
            <p className="text-center text-xs font-bold text-zinc-200" data-botao-target={view.target}>
              {golden ? "✨ Gol de ouro!" : view.target === 1 ? "Quem fizer 1 gol vence" : `Quem fizer ${view.target} gols vence`}
            </p>
            {playing && !golden && left <= SHOW_TURNS && <p className="text-center text-xs font-bold text-amber-300" data-botao-left={left}>{left === 1 ? "Última vez!" : `Faltam ${left} vezes`}</p>}
            <div className="h-5">{playing && !moving && <TimeBar deadline={view.deadline} totalMs={TIMING.AIM_MS} serverNow={session.serverNow} ticking={myTurn} />}</div>
          </div>
          {card(side === "home" ? "away" : "home")}
        </div>

        <div className="botao-field">
          <Pitch
            ref={pitch}
            side={side}
            table={view.table}
            canFlick={canFlick}
            cheer={cheer}
            onFlick={(f) => {
              setSent(view.eventSeq);
              session.send({ type: "flick", ...f });
            }}
          />
          <AnimatePresence>
            {cheer && (
              <motion.p
                key="goal"
                className="botao-cheer"
                style={{ color: SIDE_COLOR[cheer] }}
                initial={{ scale: 0.3, opacity: 0, rotate: -8 }}
                animate={{ scale: [0.3, 1.2, 1], opacity: 1, rotate: -4 }}
                exit={{ opacity: 0, scale: 1.3 }}
                transition={{ duration: 0.45 }}
                onAnimationStart={() => (!mine || cheer === side ? sfx.goal() : sfx.conceded())}
                data-botao-cheer={cheer}
              >
                GOL!
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        <div className="botao-feed">
          <FeedList entries={feed} visible={8} />
        </div>
      </div>
    </GameFrame>
  );
}
