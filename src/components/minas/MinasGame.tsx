"use client";

import "./minas.css";
import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Bot, Eye, Pickaxe, Timer, WifiOff, ZoomIn, ZoomOut } from "lucide-react";
import { FeedList } from "@/components/feed/EventFeed";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";
import { GameFrame, type MatchEnd, Reactions, type StatusTone, useEventSounds } from "@/components/roomkit/GameFrame";
import { useTimeLeft } from "@/components/roomkit/TimeBar";
import type { SeatSession } from "@/components/roomkit/useSeatSession";
import { FIELDS, type MinasClientMessage, type MinasView, TIMING } from "@/lib/minas/engine";
import { MINAS_ERROR_LABEL, clockLabel, myChips, resultLabel, standingLine } from "@/lib/minas/feed";
import { ZOOM_SQUARE, squareSize, tapOn } from "@/lib/minas/layout";
import { playerColor } from "@/lib/playerColors";
import { type Mark, MinasField } from "./MinasField";
import { FlagIcon, MineIcon } from "./icons";
import { MINAS_RULES } from "./rules";
import { sfx } from "./sfx";

export type MinasSession = SeatSession<MinasView, MinasClientMessage>;
type Racer = MinasView["players"][number];

/** The mines stay in sight this long before the end panel covers them. */
const REVEAL_MS = 2600;
/** Without an answer after this, what I did there is no longer shown. */
const MARK_MS = 1200;
const HINT_MS = 260;

export default function MinasGame({ session, onExit, title }: { session: MinasSession; onExit: () => void; title: string }) {
  const { view, me, serverNow, send } = session;
  const [flagging, setFlagging] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [marks, setMarks] = useState<ReadonlyMap<number, { mark: Mark; was: string }>>(new Map());
  const [hint, setHint] = useState<readonly number[]>([]);
  const [shownEnd, setShownEnd] = useState(0);
  const { box, ref: boxRef } = useBox();

  const mine = view?.players.find((p) => p.id === me);
  const playing = view?.phase === "playing";
  const over = view?.phase === "game_over";
  const gameNumber = view?.gameNumber ?? 0;
  const startLeft = useTimeLeft(view?.startAt ?? 0, serverNow, playing);
  const stuckLeft = useTimeLeft(mine?.stuckUntil ?? 0, serverNow, playing);
  const waiting = !!playing && startLeft > 0;
  const stuck = !!playing && !!mine && stuckLeft > 0;

  useEventSounds(view, (v) => {
    for (const e of v.events) {
      if (e.t === "half") sfx.half();
      if (e.t !== "boom") continue;
      if (e.p !== me) sfx.farBoom();
      else {
        sfx.boom();
        navigator.vibrate?.([60, 40, 120]);
      }
    }
  });

  const count = waiting ? Math.min(3, Math.ceil(startLeft / 1000)) : 0;
  const counted = useRef(0);
  useEffect(() => {
    if (count > 0) sfx.tick();
    else if (counted.current > 0) sfx.go();
    counted.current = count;
  }, [count]);

  useEffect(() => {
    if (!over) return;
    const t = setTimeout(() => setShownEnd(gameNumber), REVEAL_MS);
    return () => clearTimeout(t);
  }, [over, gameNumber]);

  useEffect(() => {
    if (hint.length === 0) return;
    const t = setTimeout(() => setHint([]), HINT_MS);
    return () => clearTimeout(t);
  }, [hint]);

  // The magnifying glass opens on the middle of the field, where the clearing is.
  const field = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = field.current?.querySelector(".minas-box");
    if (zoom && el) el.scrollTo((el.scrollWidth - el.clientWidth) / 2, (el.scrollHeight - el.clientHeight) / 2);
  }, [zoom]);

  if (!view) return null;
  const { cols, rows, label } = FIELDS[view.field];
  const { squares } = view;
  const off = !playing || waiting || stuck || !mine;

  const note = (at: number, mark: Mark) => {
    setMarks((m) => new Map(m).set(at, { mark, was: squares[at] }));
    setTimeout(() => setMarks((m) => new Map([...m].filter(([i]) => i !== at))), MARK_MS);
  };
  const tap = (at: number, withFlag: boolean) => {
    if (off) return;
    const what = tapOn(view.field, squares, at, withFlag || flagging);
    if (!what) return;
    if (what.do === "hint") return setHint(what.squares);
    if (what.do === "flag") {
      sfx.flag();
      note(at, squares[at] === "f" ? "unflag" : "flag");
      return send({ type: "flag", at });
    }
    sfx.dig();
    if (what.do === "open") note(at, "dig");
    send({ type: what.do, at });
  };
  // What I did stops counting as soon as the server says something new about that square.
  const live = new Map([...marks].flatMap(([at, m]) => (m.was === squares[at] ? [[at, m.mark] as const] : [])));

  const ranked = [...view.players].sort((a, b) => b.percent - a.percent || a.booms - b.booms);
  const [first, second] = ranked;
  const tied = !!second && first.percent === second.percent;
  const allTied = ranked.every((p) => p.percent === first.percent);
  const nameOf = (id: string | null) => view.players.find((p) => p.id === id)?.name ?? "Alguém";

  let status: { text: string; tone?: StatusTone };
  if (over) status = view.winnerId === me ? { text: "Você limpou o campo primeiro!", tone: "good" } : { text: `${nameOf(view.winnerId)} venceu!`, tone: mine ? "bad" : "info" };
  else if (waiting) status = { text: "O mesmo campo pra todo mundo. Preparar!" };
  else if (stuck) status = { text: "Você pisou numa mina!", tone: "bad" };
  else if (allTied) status = { text: "Tudo empatado!" };
  else if (tied) status = { text: "Empate na liderança!" };
  else if (first.id === me) status = { text: "Você está na frente!", tone: "good" };
  else status = { text: `${first.name} está na frente`, tone: mine ? "me" : "info" };

  const end: MatchEnd | null =
    over && view.standings && shownEnd === gameNumber
      ? {
          rows: view.standings.map((s) => ({ id: s.playerId, name: s.name, color: playerColor(view.players, s.playerId), detail: resultLabel(s), stats: standingLine(s) })),
          chips: myChips(view.standings.find((s) => s.playerId === me), view.tookMs),
        }
      : null;

  const fence = box.w < 480 ? 3 : 8;
  const room = [box.w - fence * 2, box.h - fence * 2] as const;
  const fit = squareSize(cols, rows, ...room);
  const small = fit < ZOOM_SQUARE;
  const size = squareSize(cols, rows, ...room, zoom && small);

  return (
    <GameFrame
      game="minas"
      session={session}
      title={title}
      onExit={onExit}
      status={status}
      rules={MINAS_RULES}
      errorLabels={MINAS_ERROR_LABEL}
      end={end}
      leaveText="Os outros continuam sem você. Dá pra voltar pelo mesmo link e seguir de onde parou."
      sfx={sfx}
    >
      <div className="minas">
        <div className="minas-race">
          <div className="minas-racers" data-many={view.players.length > 4}>
            {view.players.map((p) => (
              <RacerRow key={p.id} racer={p} color={playerColor(view.players, p.id)} isMe={p.id === me} leads={!tied && p.id === first.id} session={session} playing={!!playing} />
            ))}
          </div>
        </div>

        <div className="minas-field" ref={field} data-minas-field={view.field} data-off={stuck ? "stuck" : undefined}>
          <div className="minas-box" ref={boxRef}>
            {squares && box.w > 0 ? (
              <MinasField key={gameNumber} cols={cols} rows={rows} squares={squares} size={size} fence={fence} marks={live} hint={hint} off={off} onTap={tap} />
            ) : (
              !squares && (
                <div className="m-auto max-w-sm space-y-2 rounded-2xl bg-black/50 p-6 text-center" data-minas-watching="">
                  <Eye className="mx-auto h-8 w-8 text-lime-300" />
                  <p className="font-black text-white">Cada um está limpando a própria cópia do campo.</p>
                  <p className="text-sm text-zinc-300">Acompanhe a corrida por aqui. No fim, o campo de quem vencer aparece pra você.</p>
                </div>
              )
            )}
          </div>
          {count > 0 && (
            <div className="minas-cover" data-minas-countdown={count}>
              <motion.span key={count} initial={{ scale: 1.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.25 }} className="grid h-28 w-28 place-items-center rounded-full bg-black/75 text-7xl font-black text-white shadow-2xl ring-4 ring-lime-400">
                {count}
              </motion.span>
            </div>
          )}
          {stuck && (
            <div className="minas-cover" data-minas-stuck="">
              <div className="minas-stuck flex flex-col items-center gap-1 rounded-3xl bg-black/80 px-7 py-4 shadow-2xl ring-2 ring-red-400">
                <MineIcon lit className="h-16 w-16" />
                <p className="text-3xl font-black tabular-nums text-white">Preso! {Math.ceil(stuckLeft / 1000)}s</p>
                <p className="text-xs font-semibold text-red-200">Os outros continuam cavando</p>
              </div>
            </div>
          )}
        </div>

        <div className="minas-feed">
          <FeedList entries={session.feed} visible={6} className="w-full" />
        </div>

        <div className="minas-tools">
          {mine && (
            <>
              <span className="flex h-9 items-center gap-1.5 rounded-xl bg-black/50 px-2.5 text-sm font-black tabular-nums text-white" title="Minas que faltam marcar" data-minas-left={view.minesLeft}>
                <MineIcon className="h-5 w-5" /> {view.minesLeft}
              </span>
              <span className="minas-switch h-10 rounded-xl bg-black/60 p-0.5" role="group" aria-label="O que o toque faz">
                {([false, true] as const).map((f) => (
                  <button
                    key={String(f)}
                    type="button"
                    onClick={() => setFlagging(f)}
                    aria-pressed={flagging === f}
                    data-minas-tool={f ? "flag" : "dig"}
                    className={`flex items-center gap-1 rounded-[0.6rem] px-2.5 text-sm font-black transition-colors ${flagging === f ? (f ? "bg-red-600 text-white" : "bg-lime-500 text-lime-950") : "text-zinc-300"}`}
                  >
                    {f ? <FlagIcon className="h-5 w-5" /> : <Pickaxe className="h-4 w-4" />} {f ? "Bandeira" : "Cavar"}
                  </button>
                ))}
              </span>
              {small && (
                <button type="button" onClick={() => setZoom((z) => !z)} aria-pressed={zoom} aria-label={zoom ? "Ver o campo inteiro" : "Aumentar as casas"} data-minas-zoom="" className="grid h-9 w-9 place-items-center rounded-xl bg-black/50 text-white hover:bg-black/70">
                  {zoom ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
                </button>
              )}
            </>
          )}
          <Clock view={view} serverNow={serverNow} />
          <span className="text-xs font-semibold text-zinc-300 max-sm:hidden">{label}</span>
        </div>
      </div>
    </GameFrame>
  );
}

/** Size of the box the field has to fit in. */
function useBox() {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const watch = new ResizeObserver(() => setBox((b) => (b.w === el.offsetWidth && b.h === el.offsetHeight ? b : { w: el.offsetWidth, h: el.offsetHeight })));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return { box, ref };
}

/** Time since the field opened. */
function Clock({ view, serverNow }: { view: MinasView; serverNow: () => number }) {
  const left = useTimeLeft(view.startAt + TIMING.LIMIT_MS, serverNow, view.phase === "playing");
  const ms = view.phase === "game_over" ? view.tookMs : Math.max(0, TIMING.LIMIT_MS - left);
  return (
    <span className="flex h-9 items-center gap-1.5 rounded-xl bg-black/50 px-2.5 text-sm font-black tabular-nums text-white" data-minas-clock="">
      <Timer className="minas-extra h-4 w-4 text-lime-300" /> {clockLabel(ms)}
    </span>
  );
}

function RacerRow({ racer, color, isMe, leads, session, playing }: { racer: Racer; color: string; isMe: boolean; leads: boolean; session: MinasSession; playing: boolean }) {
  const stuck = useTimeLeft(racer.stuckUntil, session.serverNow, playing) > 0 && playing;
  return (
    <div className={`minas-racer ${isMe ? "ring-1 ring-white/50" : ""}`} data-minas-racer={racer.id} data-percent={racer.percent} data-booms={racer.booms} data-stuck={stuck}>
      <div className="minas-racer-face">
        {racer.bot ? (
          <span className="grid h-8 w-8 place-items-center rounded-full text-black" style={{ background: color }}>
            <Bot className="h-5 w-5" />
          </span>
        ) : (
          <PlayerAvatar avatarUrl={racer.avatarUrl} name={racer.name} className="h-8 w-8" />
        )}
      </div>
      <div className="min-w-0">
        <p className="flex items-center gap-1 text-xs font-bold text-white">
          <span className="truncate">{isMe ? "Você" : racer.name}</span>
          {leads && <span aria-label="na frente">👑</span>}
          {!racer.connected && <WifiOff className="h-3 w-3 shrink-0 text-red-300" aria-label="desconectou" />}
          <span className="ml-auto flex shrink-0 items-center gap-1 tabular-nums">
            {stuck ? <span className="rounded bg-red-600 px-1 text-[0.65rem] font-black text-white">preso</span> : racer.booms > 0 && <span className="text-[0.7rem] text-red-200">💥{racer.booms}</span>}
            {racer.percent}%
          </span>
        </p>
        <div className="mt-0.5 h-2 overflow-hidden rounded-full bg-white/15">
          <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${racer.percent}%`, background: color }} />
        </div>
      </div>
      <Reactions session={session} of={racer.id} />
    </div>
  );
}
