"use client";

import "./minigolfe.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { Flag, WifiOff } from "lucide-react";
import { GameFrame, type MatchEnd, Reactions, type StatusTone } from "@/components/roomkit/GameFrame";
import { TimeBar } from "@/components/roomkit/TimeBar";
import type { SeatSession } from "@/components/roomkit/useSeatSession";
import { LIMIT, type MinigolfeClientMessage, type MinigolfeView, TIMING, currentHole, parOf, totalOf } from "@/lib/minigolfe/engine";
import { MINIGOLFE_ERROR_LABEL, myChips, resultLabel, scoreName, shortName, standingLine, strokesLabel } from "@/lib/minigolfe/feed";
import type { Aim } from "@/lib/minigolfe/fit";
import { tidyPutt } from "@/lib/minigolfe/physics";
import { playerColor } from "@/lib/playerColors";
import { Field, type MomentKind, type PendingPutt } from "./Field";
import { Scorecard } from "./Scorecard";
import { MINIGOLFE_RULES } from "./rules";
import { drawSfx, sfx } from "./sfx";

interface MinigolfeGameProps {
  session: SeatSession<MinigolfeView, MinigolfeClientMessage>;
  /** The server clock, smooth (lib/minigolfe/clock.ts). */
  clock: () => number;
  title: string;
  onExit: () => void;
}

/** If the server never answers a putt, the ball goes back to where the server says it is. */
const ANSWER_MS = 3000;
const MOMENT_MS = 1700;

const names = (list: string[]) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} e ${list[list.length - 1]}`);

export default function MinigolfeGame({ session, clock, title, onExit }: MinigolfeGameProps) {
  const { me, send } = session;
  const view = session.view!;
  const hole = currentHole(view);
  const mine = view.players.find((p) => p.id === me);
  const [sent, setSent] = useState<(PendingPutt & { game: number }) | null>(null);
  const [aim, setAim] = useState<Aim | null>(null);
  const [moment, setMoment] = useState<{ id: number; text: string; tone: "good" | "bad" | "ace" | "news" } | null>(null);
  const momentNo = useRef(0);

  // My putt is mine to show until the server's version of it (same number) arrives.
  const pending = sent && sent.game === view.gameNumber && sent.hole === hole.id && view.phase === "playing" && (mine?.roll?.no ?? 0) < sent.no ? sent : null;
  const canPutt = view.phase === "playing" && !!mine && !mine.done && !mine.rolling && !pending && session.status !== "reconnecting";

  useEffect(() => {
    if (!sent) return;
    const t = setTimeout(() => setSent(null), ANSWER_MS);
    return () => clearTimeout(t);
  }, [sent]);
  const { error } = session;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (error) setSent(null);
  }, [error]);
  useEffect(() => {
    if (!moment) return;
    const t = setTimeout(() => setMoment(null), MOMENT_MS);
    return () => clearTimeout(t);
  }, [moment]);

  const putt = ({ vx, vy, power }: Aim) => {
    const v = tidyPutt(vx, vy);
    if (!v || !mine) return;
    const at = Math.max(0, Math.floor(clock() - view.startedAt));
    sfx.putt(power);
    setSent({ game: view.gameNumber, hole: hole.id, no: (mine.roll?.no ?? 0) + 1, from: mine.ball, vx: v.x, vy: v.y, at });
    send({ type: "putt", vx: v.x, vy: v.y, at });
  };

  const onMoment = (kind: MomentKind, id: string) => {
    const p = view.players.find((x) => x.id === id);
    if (!p) return;
    const strokes = p.strokes + (id === me && pending ? 1 : 0);
    const show = (text: string, tone: "good" | "bad" | "ace" | "news") => setMoment({ id: ++momentNo.current, text, tone });
    if (kind === "water") {
      if (id !== me) return;
      sfx.splash();
      return show("Bola na água! Mais uma tacada", "bad");
    }
    if (strokes === 1) {
      // Somebody else's ace is news at the top: I may be aiming.
      if (id !== me) return show(`🌟 ${p.name}: buraco em uma!`, "news");
      sfx.ace();
      return show("Buraco em uma!", "ace");
    }
    if (id === me) {
      sfx.cup();
      show(scoreName(strokes, hole.par), "good");
    }
  };

  const playing = view.players.filter((p) => !p.done);
  let status: { text: string; tone?: StatusTone } = { text: "" };
  if (view.phase === "card") status = { text: view.hole === view.course.length - 1 ? "Último buraco fechado" : "Buraco fechado" };
  else if (view.phase === "game_over") status = { text: "Fim do campo" };
  else if (aim && canPutt) status = { text: "Solte pra tacar, ou volte ao começo pra desistir", tone: "me" };
  else if (canPutt) status = { text: mine!.strokes === 0 ? "Puxe pra trás e solte pra tacar" : `Sua ${mine!.strokes + 1}ª tacada, de ${LIMIT}`, tone: "me" };
  else if (mine && !mine.done) status = { text: "Bola rolando…" };
  else if (mine) status = { text: `${mine.holed ? `Você fechou com ${strokesLabel(mine.strokes)}` : "Você não fechou este buraco"}. ${playing.length > 0 ? `Falta ${names(playing.map((p) => p.name))}` : ""}`, tone: mine.holed ? "good" : "bad" };
  else status = { text: playing.length > 0 ? `Jogando: ${names(playing.map((p) => p.name))}` : "" };

  const { standings, course, phase, winnerId, players } = view;
  const end = useMemo<MatchEnd | null>(() => {
    if (phase !== "game_over" || !standings) return null;
    const par = parOf(course);
    const same = (i: number) => standings.findIndex((s) => s.strokes === standings[i].strokes && s.won === standings[i].won) + 1;
    return {
      rows: standings.map((s, i) => ({ id: s.playerId, name: s.name, detail: resultLabel(s), stats: standingLine(s, par), color: playerColor(players, s.playerId), rank: same(i) })),
      chips: myChips(standings.find((s) => s.playerId === me), par),
      ...(winnerId === null && {
        headline: {
          tone: "spectator" as const,
          kicker: "Fim do campo",
          title: "Empate!",
          subtitle: `${names(standings.filter((_, i) => same(i) === 1).map((s) => (s.playerId === me ? "você" : s.name)))} com ${strokesLabel(standings[0].strokes)}`,
        },
      }),
    };
  }, [phase, standings, course, winnerId, players, me]);

  return (
    <GameFrame
      game="minigolfe"
      session={session}
      title={title}
      onExit={onExit}
      status={status}
      myTurn={canPutt && mine!.strokes === 0 && `Buraco ${view.hole + 1}: sua vez de tacar`}
      rules={MINIGOLFE_RULES}
      errorLabels={MINIGOLFE_ERROR_LABEL}
      end={end}
      leaveText="Enquanto você estiver fora, os buracos contam como não fechados. Dá pra voltar pelo mesmo link."
      sfx={view.phase === "game_over" && view.winnerId === null ? drawSfx : sfx}
    >
      <div className="golf">
        <div className="golf-info" data-golf-hole={view.hole + 1}>
          <div className="min-w-0">
            <p className="golf-kicker">
              Buraco {view.hole + 1}/{view.course.length} · par {hole.par}
            </p>
            <p className="truncate text-base font-black leading-tight text-white">{hole.name}</p>
          </div>
          {view.phase === "playing" && <TimeBar deadline={view.deadline} totalMs={TIMING.HOLE_MS} serverNow={clock} ticking={!!mine && !mine.done} className="golf-time" />}
        </div>

        <ul className="golf-people">
          {view.players.map((p) => (
            <li key={p.id} className="golf-person" data-golf-player={p.id} data-strokes={p.strokes} data-done={p.done ? "" : undefined} data-me={p.id === me ? "" : undefined}>
              <span className="golf-dot" style={{ background: playerColor(view.players, p.id) }} />
              <span className="min-w-0 flex-1 truncate">{p.id === me ? "Você" : shortName(p)}</span>
              {!p.connected && <WifiOff className="h-3.5 w-3.5 shrink-0 text-red-300" aria-label="caiu" />}
              {p.done && p.holed && <Flag className="h-3.5 w-3.5 shrink-0 fill-red-400 text-red-400" aria-label="fechou" />}
              <span className="golf-strokes" aria-label={`${strokesLabel(p.strokes)} neste buraco`}>
                {p.strokes}
              </span>
              <span className="golf-total" title="No campo inteiro">
                {view.phase === "playing" ? totalOf(p) + p.strokes : totalOf(p)}
              </span>
              <Reactions session={session} of={p.id} />
            </li>
          ))}
        </ul>

        <Field view={view} me={me} clock={clock} canPutt={canPutt} pending={pending} onPutt={putt} onAim={setAim} onMoment={onMoment} />

        {view.phase === "playing" && (
          <div key={`${view.gameNumber}-${view.hole}`} className="golf-banner" aria-hidden>
            <span>Buraco {view.hole + 1}</span>
            <strong>{hole.name}</strong>
          </div>
        )}
        {moment && (
          <div key={moment.id} className={`golf-moment golf-moment-${moment.tone}`} data-golf-moment="">
            {moment.text}
          </div>
        )}
        {view.phase !== "playing" && <Scorecard view={view} me={me} clock={clock} onReady={() => send({ type: "ready" })} />}
      </div>
    </GameFrame>
  );
}
