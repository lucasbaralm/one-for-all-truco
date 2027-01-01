"use client";

import "./sinuca.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bot } from "lucide-react";
import { FeedList } from "@/components/feed/EventFeed";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";
import { GameFrame, type MatchEnd, Reactions } from "@/components/roomkit/GameFrame";
import { TimeBar } from "@/components/roomkit/TimeBar";
import type { SeatSession } from "@/components/roomkit/useSeatSession";
import { firstAim, layoutFor, rotate, speedOf, unit } from "@/lib/sinuca/aim";
import { type Side, type SinucaClientMessage, type SinucaView, TIMING, groupOf, groupOfSide, leftOf, otherSide, targetsOf } from "@/lib/sinuca/engine";
import { GROUP_LABEL, SIDE_COLOR, SINUCA_ERROR_LABEL, bannerOf, headlineOf, momentOf, myChips, resultLabel, sideOf, sinucaLines, standingLine } from "@/lib/sinuca/feed";
import type { Scene } from "@/lib/sinuca/film";
import type { Point, Table } from "@/lib/sinuca/physics";
import { MiniBall } from "./Ball";
import { PoolTable, type PoolTableHandle } from "./PoolTable";
import { PowerBar } from "./PowerBar";
import { SINUCA_RULES } from "./rules";
import { sfx } from "./sfx";
import { usePlayback } from "./usePlayback";

export type SinucaSession = SeatSession<SinucaView, SinucaClientMessage>;

/** If the server says nothing after a shot (refused, connection down), the cue comes back. */
const SENT_MS = 1500;
const SOLIDS = [1, 2, 3, 4, 5, 6, 7];
const STRIPES = [9, 10, 11, 12, 13, 14, 15];

/** The size of the space under the status line; null until it is measured. */
function useStage() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const watch = new ResizeObserver(([entry]) => setSize({ w: Math.floor(entry.contentRect.width), h: Math.floor(entry.contentRect.height) }));
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  return { ref, size };
}

export default function SinucaGame({ session, onExit, title }: { session: SinucaSession; onExit: () => void; title: string }) {
  if (!session.view) return null;
  return <Match session={session} view={session.view} onExit={onExit} title={title} />;
}

function Match({ session, view, onExit, title }: { session: SinucaSession; view: SinucaView; onExit: () => void; title: string }) {
  const { me } = session;
  const { ref, size } = useStage();
  const layout = size && layoutFor(size.w, size.h);
  const pool = useRef<PoolTableHandle>(null);
  // What I am preparing belongs to one shot: when the next one comes it is all new.
  const [aimed, setAimed] = useState<{ no: number; aim: Point } | null>(null);
  const [placed, setPlaced] = useState<{ no: number; at: Point } | null>(null);
  const [power, setPower] = useState(0);
  const [sent, setSent] = useState<number | null>(null);
  useEffect(() => {
    if (sent === null) return;
    const t = setTimeout(() => setSent(null), SENT_MS);
    return () => clearTimeout(t);
  }, [sent]);

  const at = view.hand !== null && placed?.no === view.shotNo ? placed.at : null;
  const table = useMemo<Table>(() => (at ? view.table.map((p, i) => (i === 0 ? at : p)) : view.table), [view.table, at]);
  const draw = useCallback((scene: Scene) => pool.current?.draw(scene), []);
  const moving = usePlayback(view, table, session.serverNow, draw);
  // While the balls roll, everything around the table still tells the story up to this shot.
  const [settled, setSettled] = useState(view);
  if (!moving && settled !== view) setSettled(view);
  const told = moving ? settled : view;
  // The table is only drawn once the space is measured: the first picture comes right after.
  const ready = layout !== null;
  useEffect(() => {
    if (ready && !moving) draw({ balls: table.map((p) => p && { ...p, size: 1, dx: 1, dy: 0, roll: 0 }), cue: null });
  }, [ready, layout?.standing, moving, table, draw]);

  const mySide = sideOf(view, me);
  const left = mySide ?? 0;
  const playing = view.phase === "playing";
  const player = view.players[view.turn];
  const myTurn = playing && !moving && player?.id === me;
  const active = myTurn && sent !== view.shotNo;
  const targets = useMemo(() => (player ? targetsOf(view, player.side) : []), [view, player]);
  const aim = useMemo(() => (aimed?.no === view.shotNo ? aimed.aim : view.table[0] ? firstAim(view.table, targets) : { x: 1, y: 0 }), [aimed, view.shotNo, view.table, targets]);

  const turnBy = (angle: number) => setAimed({ no: view.shotNo, aim: unit(rotate(aim, angle)) });
  const shoot = (p: number) => {
    const v = speedOf(p);
    setSent(view.shotNo);
    session.send({ type: "shot", no: view.shotNo, vx: aim.x * v, vy: aim.y * v, ...(at ? { cue: at } : {}) });
  };

  // The arrows of the keyboard turn the aim, wherever the focus is.
  const turning = useRef(turnBy);
  useEffect(() => {
    turning.current = turnBy;
  });
  useEffect(() => {
    if (!active) return;
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      turning.current((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 0.002 : 0.012));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [active]);

  // Until the balls stop, the history doesn't know either.
  const held = moving ? sinucaLines(view, me).length : 0;
  const feed = held > 0 ? session.feed.slice(0, -held) : session.feed;
  const shooter = view.players.find((p) => p.id === view.replay?.p);
  const status = moving ? { text: shooter?.id === me ? "Lá vai…" : `Tacada de ${shooter?.name ?? "alguém"}…`, tone: "info" as const } : momentOf(view, me);

  // A reload in the middle doesn't show again what already happened.
  const [first] = useState(view.eventSeq);
  const banner = !moving && playing && view.eventSeq !== first ? bannerOf(view, me) : null;

  const over = view.phase === "game_over" && !moving ? view.standings : null;
  const end: MatchEnd | null = over && {
    rows: over.map((s) => ({ id: s.playerId, name: s.name, color: SIDE_COLOR[s.side], detail: resultLabel(s), stats: standingLine(s), rank: view.winnerSide === null || s.side === view.winnerSide ? 1 : 2 })),
    chips: myChips(over.find((s) => s.playerId === me)),
    headline: headlineOf(view, me),
    won: !!view.winnerId && sideOf(view, me) !== null && sideOf(view, me) === sideOf(view, view.winnerId),
  };
  // The whole pair wins, not only the first of them.
  const winnerId = view.winnerSide !== null && view.winnerSide === mySide ? me : view.winnerId;

  const card = (side: Side, where: "a" | "b") => {
    const people = told.players.filter((p) => p.side === side);
    const group = groupOfSide(told, side);
    const missing = leftOf(told, side);
    const on = playing && !moving && player?.side === side;
    const mark = missing === 0 ? [8] : group === "solids" ? SOLIDS : group === "stripes" ? STRIPES : [];
    return (
      <section className={`sinuca-card ${on ? "is-on" : ""}`} style={{ gridArea: where, "--side": SIDE_COLOR[side] } as React.CSSProperties} data-sinuca-card={side} data-group={group ?? ""} data-left={missing ?? ""} data-on={on}>
        <div className="sinuca-people">
          {people.map((p) => (
            <div key={p.id} className={`sinuca-person ${on && player?.id === p.id ? "is-turn" : ""}`}>
              <Reactions session={session} of={p.id} />
              {p.bot ? (
                <span className="sinuca-face bg-emerald-500 text-emerald-950">
                  <Bot className="h-4 w-4" />
                </span>
              ) : (
                <PlayerAvatar avatarUrl={p.avatarUrl} name={p.name} className="sinuca-face" />
              )}
              <span className="min-w-0 truncate">{p.id === me ? "Você" : p.name}</span>
              {!p.connected && !p.bot && <span className="text-[0.65rem] font-bold text-red-300">fora</span>}
            </div>
          ))}
        </div>
        <div className="sinuca-balls" aria-label={missing === null ? "Mesa aberta" : `Faltam ${missing}`}>
          {mark.length === 0 ? <span className="sinuca-open">mesa aberta</span> : mark.map((b) => <MiniBall key={b} ball={b} down={!told.table[b]} />)}
        </div>
        <p className="sinuca-group">{group ? (missing === 0 ? "Agora é a 8" : `${GROUP_LABEL[group][0].toUpperCase()}${GROUP_LABEL[group].slice(1)}: falta${missing === 1 ? "" : "m"} ${missing}`) : "Mesa aberta"}</p>
        <div className="sinuca-clock">{on && <TimeBar deadline={view.deadline} totalMs={TIMING.AIM_MS} serverNow={session.serverNow} ticking={myTurn} />}</div>
      </section>
    );
  };

  return (
    <GameFrame
      game="sinuca"
      session={{ ...session, feed, view: { ...view, winnerId } }}
      title={title}
      onExit={onExit}
      status={status}
      myTurn={myTurn && "Sua vez na sinuca!"}
      rules={SINUCA_RULES}
      errorLabels={SINUCA_ERROR_LABEL}
      end={end}
      leaveText="Enquanto você estiver fora, a sua vez vira falta. Dá pra voltar pelo mesmo link."
      sfx={sfx}
    >
      <div ref={ref} className="sinuca-stage">
        {layout && (
          <div className="sinuca-layout" data-panels={layout.panels} data-moving={moving}>
            {card(left, "a")}
            <div className="sinuca-center" style={{ gridArea: "t" }}>
              <div className="relative">
                <PoolTable
                  ref={pool}
                  table={table}
                  standing={layout.standing}
                  width={layout.width}
                  height={layout.height}
                  active={active}
                  aim={aim}
                  onAim={(to) => setAimed({ no: view.shotNo, aim: to })}
                  power={power}
                  hand={view.hand}
                  onPlace={(to) => {
                    // The aim stays where it was pointing, now from the new place.
                    setAimed({ no: view.shotNo, aim });
                    setPlaced({ no: view.shotNo, at: to });
                  }}
                  targets={targets}
                  hint={view.broken && targets.some((b) => groupOf(b) === null || view.group !== null)}
                />
                {banner && (
                  <div key={view.eventSeq} className={`sinuca-banner ${banner.bad ? "is-bad" : ""}`} data-sinuca-banner="">
                    <b>{banner.title}</b>
                    <span>{banner.text}</span>
                  </div>
                )}
              </div>
              <PowerBar active={active} power={power} onPower={setPower} onShoot={shoot} onTurn={turnBy} />
            </div>
            {card(otherSide(left), "b")}
            {layout.feed && (
              <div className="sinuca-feed">
                <FeedList entries={feed} visible={9} />
              </div>
            )}
          </div>
        )}
      </div>
    </GameFrame>
  );
}
