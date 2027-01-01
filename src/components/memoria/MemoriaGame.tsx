"use client";

import "./memoria.css";
import { type KeyboardEvent, useCallback, useState } from "react";
import { Bot, WifiOff } from "lucide-react";
import { FeedList } from "@/components/feed/EventFeed";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";
import { GameFrame, Reactions, useEventSounds } from "@/components/roomkit/GameFrame";
import { TimeBar } from "@/components/roomkit/TimeBar";
import type { SeatSession } from "@/components/roomkit/useSeatSession";
import type { MemoriaView } from "@/lib/memoria/engine";
import { MEMORIA_ERROR_LABEL, type MemoriaClientMessage } from "@/lib/memoria/protocol";
import { myChips, resultLabel, standingLine } from "@/lib/memoria/summary";
import { TIMING } from "@/lib/memoria/timing";
import { playerColor } from "@/lib/playerColors";
import { MemoryCard } from "./Cards";
import { boardLayout, neighbor } from "./layout";
import { RULES } from "./rules";
import { sfx } from "./sfx";
import { statusOf } from "./status";

export type MemoriaSession = SeatSession<MemoriaView, MemoriaClientMessage>;

/** The size of an element, followed as it changes. */
function useSize() {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

function Board({ view, me, send }: { view: MemoriaView; me: string; send: MemoriaSession["send"] }) {
  const [ref, size] = useSize();
  const [focus, setFocus] = useState(0);
  const cards = view.faces.length;
  const layout = size && boardLayout(cards, size.width, size.height);
  const seated = view.players.some((p) => p.id === me);
  const missed = view.open.length === 2 && view.taken[view.open[0]] === null;
  const mine = view.turn === me;

  // Out of turn the server answers "Calma, ainda não é a sua vez": better than a card that does nothing.
  const wants = seated && view.phase === "playing" && (!mine || view.canFlip);
  const { faces } = view;
  const flip = useCallback(
    (at: number) => {
      setFocus(at);
      if (wants && faces[at] === null) send({ type: "flip", at });
    },
    [wants, faces, send]
  );

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!layout) return;
    const at = Number((e.target as HTMLElement).getAttribute("data-memoria-card"));
    const to = neighbor(at, e.key, layout.cols, cards);
    if (to === at) return;
    e.preventDefault();
    setFocus(to);
    e.currentTarget.querySelector<HTMLElement>(`[data-memoria-card="${to}"]`)?.focus();
  };

  return (
    <div className="mem-board" ref={ref} data-memoria-board={cards}>
      {layout && (
        <div
          key={view.gameNumber}
          className="mem-grid"
          role="group"
          aria-label="Cartas na mesa"
          onKeyDown={onKeyDown}
          style={{ "--cols": layout.cols, "--w": `${layout.cardW}px`, "--h": `${layout.cardH}px`, "--gap": `${layout.gap}px` } as React.CSSProperties}
        >
          {faces.map((face, i) => {
            const owner = view.taken[i];
            return (
              <MemoryCard
                key={i}
                at={i}
                deck={view.deck}
                face={face}
                owner={owner === null ? null : { name: owner === me ? "você" : (view.players.find((p) => p.id === owner)?.name ?? "alguém"), color: playerColor(view.players, owner) }}
                missed={missed}
                live={view.canFlip && face === null}
                tabbable={i === Math.min(focus, cards - 1)}
                onFlip={flip}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function MemoriaGame({ session, title, onExit }: { session: MemoriaSession; title: string; onExit: () => void }) {
  const { view, me } = session;
  useEventSounds(view, (v) => {
    for (const e of v.events) {
      if (e.t === "flip") sfx.flip();
      else if (e.t === "pair") sfx.pair(e.run);
      else if (e.t === "miss") sfx.miss();
      else if (e.t === "pass") sfx.pass();
    }
  });
  if (!view) return null;

  const current = view.players.find((p) => p.id === view.turn);
  const left = view.taken.filter((t) => t === null).length / 2;
  const timed = !!current && !current.bot && view.open.length < 2;

  return (
    <GameFrame
      game="memoria"
      session={session}
      title={title}
      onExit={onExit}
      status={statusOf(view, me)}
      myTurn={view.turn === me && "Sua vez na Memória!"}
      rules={RULES}
      errorLabels={MEMORIA_ERROR_LABEL}
      sfx={sfx}
      end={
        view.standings && {
          rows: view.standings.map((s) => ({ id: s.playerId, name: s.name, detail: resultLabel(s), stats: standingLine(s), color: playerColor(view.players, s.playerId) })),
          chips: myChips(view.standings.find((s) => s.playerId === me)),
        }
      }
    >
      <div className="mem-layout">
        <div className="mem-side">
          <div className="mem-players">
            {view.players.map((p) => (
              <div key={p.id} className="mem-player" title={p.name} style={{ "--color": playerColor(view.players, p.id) } as React.CSSProperties} data-memoria-player={p.id} data-turn={p.id === view.turn ? "" : undefined} aria-current={p.id === view.turn || undefined}>
                <Reactions session={session} of={p.id} />
                {p.bot ? (
                  <span className="mem-avatar grid shrink-0 place-items-center rounded-full bg-emerald-500 text-emerald-950">
                    <Bot className="h-[60%] w-[60%]" />
                  </span>
                ) : (
                  <PlayerAvatar avatarUrl={p.avatarUrl} name={p.name} className="mem-avatar shrink-0 text-xs" />
                )}
                <span className="min-w-0 flex-1 leading-tight">
                  <span className={`block truncate text-xs font-bold ${p.connected ? "text-white" : "text-zinc-500"}`}>{/* The icon already says it is a robot, and the name has little room. */}
                    {p.id === me ? "Você" : p.bot ? p.name.replace(/^Robô /, "") : p.name}
                  </span>
                  {!p.connected ? (
                    <WifiOff className="h-3 w-3 text-red-300" aria-label="desconectado" />
                  ) : (
                    p.run > 1 && <span className="block text-[0.65rem] font-black text-amber-300" data-memoria-run={p.run}>🔥 {p.run} seguidos</span>
                  )}
                </span>
                <span className="text-lg font-black tabular-nums" style={{ color: playerColor(view.players, p.id) }} data-memoria-pairs={p.pairs} title="Pares">
                  {p.pairs}
                </span>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <span className="shrink-0 text-xs font-bold text-zinc-300" data-memoria-left={left}>
              {left === 0 ? "Todos achados" : left === 1 ? "Falta 1 par" : `Faltam ${left} pares`}
            </span>
            <TimeBar deadline={view.deadline} totalMs={TIMING.FLIP_MS} serverNow={session.serverNow} ticking={timed && view.turn === me} className={`flex-1 ${timed ? "" : "invisible"}`} />
          </div>
          <div className="mem-feed">
            <FeedList entries={session.feed} visible={6} />
          </div>
        </div>
        <Board view={view} me={me} send={session.send} />
      </div>
    </GameFrame>
  );
}
