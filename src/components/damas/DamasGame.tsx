"use client";

/* Notices and the end panel follow what the server and the board say: that is why effects update state. */
/* eslint-disable react-hooks/set-state-in-effect */

import "./damas.css";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bot, Flag, Hourglass, WifiOff } from "lucide-react";
import { FeedList } from "@/components/feed/EventFeed";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";
import { GameFrame, Reactions, type StatusTone, headerButton } from "@/components/roomkit/GameFrame";
import { useTimeLeft } from "@/components/roomkit/TimeBar";
import type { SeatSession } from "@/components/roomkit/useSeatSession";
import { Button } from "@/components/ui/button";
import { type Side, other } from "@/lib/damas/board";
import { type DamasPlayer, type DamasView, playerOfSide } from "@/lib/damas/engine";
import { SIDE_COLOR, SIDE_LABEL } from "@/lib/damas/feed";
import { DAMAS_ERROR_LABEL, type DamasClientMessage } from "@/lib/damas/protocol";
import { endHeadline, endRows, myChips, takenOf } from "@/lib/damas/summary";
import { TIMING } from "@/lib/damas/timing";
import { DamasBoard } from "./DamasBoard";
import { PieceArt } from "./PieceArt";
import { DAMAS_RULES } from "./rules";
import { sfx } from "./sfx";

export type DamasSession = SeatSession<DamasView, DamasClientMessage>;

/** The last move stays on the table a moment before the end panel covers it. */
const END_WAIT_MS = 900;

export default function DamasGame({ session, onExit, title }: { session: DamasSession; onExit: () => void; title: string }) {
  const { view, me } = session;
  const [settled, setSettled] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [showEnd, setShowEnd] = useState(false);

  const over = view?.phase === "game_over";
  useEffect(() => {
    if (!over || !settled) return setShowEnd(false);
    const t = setTimeout(() => setShowEnd(true), END_WAIT_MS);
    return () => clearTimeout(t);
  }, [over, settled]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 2600);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (over) setConfirmResign(false);
  }, [over]);

  if (!view) return null;
  const { mySide } = view;
  const playing = view.phase === "playing";
  const myMove = playing && view.moves.length > 0;
  const mover = playerOfSide(view, view.turn);
  const winner = view.players.find((p) => p.id === view.winnerId);
  const count = view.moves[0]?.captured.length ?? 0;

  let status: { text: string; tone?: StatusTone };
  if (over) status = { text: winner ? (winner.id === me ? "Você venceu!" : `${winner.name} venceu`) : "Empate", tone: winner?.id === me ? "good" : "info" };
  else if (notice) status = { text: notice, tone: "bad" };
  else if (myMove) status = { text: count > 1 ? `Sua vez: capture ${count} peças` : count === 1 ? "Sua vez: captura obrigatória" : "Sua vez", tone: "me" };
  else status = { text: `Vez de ${mover?.name ?? "alguém"} (${SIDE_LABEL[view.turn]})` };
  if (view.drawIn !== null && !notice) status = { ...status, text: `${status.text} · empate em ${view.drawIn} ${view.drawIn === 1 ? "lance" : "lances"}` };

  const bottom: Side = mySide ?? "white";
  const strip = (side: Side, where: "rival" | "mine") => {
    const p = playerOfSide(view, side);
    return p && <PlayerStrip key={where} session={session} view={view} player={p} side={side} className={where === "rival" ? "damas-rival" : "damas-mine"} />;
  };

  return (
    <>
      <GameFrame
        game="damas"
        session={session}
        title={title}
        onExit={onExit}
        status={status}
        myTurn={myMove && settled && "Sua vez nas Damas!"}
        rules={DAMAS_RULES}
        errorLabels={DAMAS_ERROR_LABEL}
        sfx={sfx}
        leaveText="Não há relógio: a partida espera por você neste mesmo link. Mas depois de 1 minuto fora, a outra pessoa pode pedir a vitória."
        tools={
          playing &&
          mySide && (
            <button onClick={() => setConfirmResign(true)} aria-label="Desistir" title="Desistir" className={headerButton} data-damas-resign="">
              <Flag className="h-4 w-4" />
            </button>
          )
        }
        end={showEnd ? { headline: endHeadline(view, me), chips: myChips(view), rows: endRows(view).map(({ side, ...row }) => ({ ...row, color: SIDE_COLOR[side] })) } : null}
      >
        <div className="damas-table" data-damas-turn={view.turn} data-damas-move={view.moveNo} data-damas-side={mySide ?? ""}>
          {strip(other(bottom), "rival")}
          <DamasBoard
            view={view}
            onMove={(from, path) => session.send({ type: "move", from, path })}
            onRefuse={(why) => setNotice(why === "must" ? "Captura obrigatória: jogue uma das peças marcadas" : "Essa peça está presa agora")}
            refused={!!session.error}
            onSettled={setSettled}
          />
          {strip(bottom, "mine")}
          <div className="damas-feed">
            <FeedList entries={session.feed} visible={9} />
          </div>
        </div>
      </GameFrame>

      <AnimatePresence>
        {confirmResign && playing && (
          <motion.div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setConfirmResign(false)}
          >
            <motion.div role="dialog" aria-label="Desistir da partida" className="w-full max-w-xs rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-center shadow-2xl" initial={{ scale: 0.9 }} animate={{ scale: 1 }} onClick={(e) => e.stopPropagation()}>
              <p className="mb-1 text-lg font-black text-white">Desistir da partida?</p>
              <p className="mb-4 text-sm text-zinc-400">A vitória vai pra {playerOfSide(view, other(bottom))?.name ?? "outra pessoa"}.</p>
              <div className="flex gap-2">
                <Button variant="secondary" className="flex-1" onClick={() => setConfirmResign(false)}>
                  Continuar
                </Button>
                <Button className="flex-1 bg-red-600 text-white hover:bg-red-700" onClick={() => session.send({ type: "resign" })} data-damas-resign-yes="">
                  Desistir
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function PlayerStrip({ session, view, player, side, className }: { session: DamasSession; view: DamasView; player: DamasPlayer; side: Side; className: string }) {
  const isMe = player.id === session.me;
  const onTurn = view.phase === "playing" && view.turn === side;
  const taken = takenOf(view, side);
  return (
    <div
      className={`relative flex min-w-0 items-center gap-2 rounded-2xl border px-2.5 py-1.5 transition-colors ${className} ${onTurn ? "border-yellow-300/80 bg-black/65" : "border-white/10 bg-black/45"}`}
      data-damas-player={player.id}
      data-turn={onTurn ? "" : undefined}
    >
      <Reactions session={session} of={player.id} />
      {player.bot ? (
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-500 text-emerald-950">
          <Bot className="h-5 w-5" />
        </span>
      ) : (
        <PlayerAvatar avatarUrl={player.avatarUrl} name={player.name} className="h-9 w-9 shrink-0" />
      )}
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 text-sm font-black leading-tight text-white">
          <span className="truncate">{player.name}</span>
          {isMe && <span className="shrink-0 text-xs font-semibold text-zinc-400">(você)</span>}
          {player.wins > 0 && <span className="shrink-0 text-xs font-black text-yellow-300">🏆 {player.wins}</span>}
        </p>
        {player.connected || view.phase !== "playing" ? (
          <p className="flex items-center gap-1 text-xs font-semibold text-zinc-300" title={`Capturou ${taken}`} data-damas-taken={taken}>
            {taken === 0 ? `Joga com as ${SIDE_LABEL[side]}` : <><PieceArt piece={side === "white" ? 3 : 1} className="h-4 w-4 shrink-0" /> capturou {taken}</>}
          </p>
        ) : (
          <Away session={session} player={player} canClaim={!!view.mySide && !isMe} />
        )}
      </div>
      <PieceArt piece={side === "white" ? 1 : 3} className={`h-9 w-9 shrink-0 ${onTurn ? "" : "opacity-60"}`} />
    </div>
  );
}

/** The other person is gone: how long until I can ask for the win, and the button. */
function Away({ session, player, canClaim }: { session: DamasSession; player: DamasPlayer; canClaim: boolean }) {
  const left = useTimeLeft(player.awaySince + TIMING.AWAY_MS, session.serverNow);
  if (canClaim && left === 0) {
    return (
      <button onClick={() => session.send({ type: "claim" })} className="mt-0.5 rounded-lg bg-yellow-400 px-2 py-0.5 text-xs font-black text-black hover:bg-yellow-300" data-damas-claim="">
        Vencer por abandono
      </button>
    );
  }
  return (
    <p className="flex items-center gap-1 text-xs font-bold text-red-300" data-damas-away="">
      <WifiOff className="h-3 w-3 shrink-0" /> <span className="truncate">saiu</span>
      {canClaim && (
        <>
          <Hourglass className="h-3 w-3 shrink-0" /> {Math.ceil(left / 1000)} s
        </>
      )}
    </p>
  );
}
