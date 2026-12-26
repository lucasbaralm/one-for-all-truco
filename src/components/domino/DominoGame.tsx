"use client";

/* This screen is mostly a reaction to server events (moves, draws, passes, the end of a hand)
   that trigger sound, notices and animation, which is why the effects below update state. */
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bot, Eye, HelpCircle, LogOut, SmilePlus, Volume2, VolumeX, WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FeedHistoryButton, FeedList } from "@/components/feed/EventFeed";
import { GameOverPanel } from "@/components/GameOverPanel";
import { ChangeGameButton } from "@/components/rooms/RoomSwitch";
import { RoomTitle } from "@/components/rooms/RoomTitle";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";
import { ScoreDelta } from "@/components/game/ScoreDelta";
import { REACTION_EMOJIS } from "@/lib/party-codes";
import { playerColor } from "@/lib/playerColors";
import { DominoEvent, DominoPlayerView, DominoView, Side, needsSideChoice, partnerSeat, sideCount } from "@/lib/domino/engine";
import { BOT_LEVEL_LABEL, FINISH_LABEL, TEAM_COLOR, mySide, pointsText, sideName, tileLabel } from "@/lib/domino/labels";
import { DOMINO_ERROR_LABEL } from "@/lib/domino/protocol";
import { dominoHeadline, myChips, resultLabel, standingLine } from "@/lib/domino/summary";
import { compareTiles, isDouble, tileOf } from "@/lib/domino/tiles";
import { useTurnAlert } from "@/lib/useTurnAlert";
import { DominoChain } from "./DominoChain";
import { DominoHand } from "./DominoHand";
import { DominoRulesDialog } from "./DominoRules";
import { DominoTileView } from "./DominoTile";
import { sfx } from "./sfx";
import type { DominoSession } from "./useDominoSession";
import "./domino.css";

interface DominoGameProps {
  session: DominoSession;
  onExit: () => void;
  title: string;
}

export type SeatPosition = "left" | "across" | "right";

/** Where each other player sits from my point of view (the next one plays on my right). */
export function seatPositions(n: number, mySeat: number): { seat: number; position: SeatPosition }[] {
  const at = (k: number) => (mySeat + k) % n;
  if (n === 2) return [{ seat: at(1), position: "across" }];
  if (n === 3) return [
    { seat: at(2), position: "left" },
    { seat: at(1), position: "right" },
  ];
  return [
    { seat: at(3), position: "left" },
    { seat: at(2), position: "across" },
    { seat: at(1), position: "right" },
  ];
}

/** Color of a side on screen: the partnership color with 4 players, the player's color otherwise. */
export const sideColor = (players: { id: string }[], side: number) => (players.length === 4 ? TEAM_COLOR[side] : playerColor(players, players[side]?.id ?? ""));

/** Where a tile played by this seat flies in from (px), so it looks like it leaves their hand. */
function flyFrom(position: SeatPosition | "me" | null) {
  if (position === "me") return { x: 0, y: 220 };
  if (position === "left") return { x: -260, y: 0 };
  if (position === "right") return { x: 260, y: 0 };
  return { x: 0, y: -220 };
}

const FINISH_TITLE = { simple: "bateu!", carroca: "bateu de carroça!", laelo: "bateu de lá-e-lô!", cruzada: "bateu de cruzada!" } as const;

export default function DominoGame({ session, onExit, title }: DominoGameProps) {
  const { view, me } = session;
  const [soundOn, setSoundOn] = useState(true);
  const [showRules, setShowRules] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  /** Tile picked that fits both ends, waiting for the end to be chosen. */
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => setSoundOn(sfx.isEnabled()), []);

  const phase = view?.phase;
  const eventSeq = view?.eventSeq ?? 0;
  const current = view ? view.players[view.turn] : undefined;
  const mySeat = view ? view.players.findIndex((p) => p.id === me) : -1;
  const mine = mySeat === -1 ? undefined : view?.players[mySeat];
  const myTurn = phase === "playing" && !!current && current.id === me;
  const gameOver = phase === "game_over";

  // ── sounds of what just happened (only the events of the last action)
  const soundedSeq = useRef<number | null>(null);
  useEffect(() => {
    if (!view) return;
    if (soundedSeq.current === null) {
      soundedSeq.current = view.eventSeq; // first screen (reconnection): do not replay the past
      return;
    }
    if (view.eventSeq === soundedSeq.current) return;
    soundedSeq.current = view.eventSeq;
    for (const e of view.events) {
      if (e.t === "play") sfx.play();
      else if (e.t === "draw") sfx.draw(e.n);
      else if (e.t === "pass") sfx.pass();
      else if (e.t === "batida") sfx.batida(e.finish);
      else if (e.t === "trancou") sfx.trancou();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventSeq]);

  // ── my turn: a "ding"; hidden tab: the title blinks
  useEffect(() => {
    if (myTurn && !document.hidden) sfx.yourTurn();
  }, [myTurn, eventSeq]);
  useTurnAlert(myTurn, "Sua vez!");

  const endSoundFor = useRef(0);
  useEffect(() => {
    if (!view || !gameOver || endSoundFor.current === view.gameNumber) return;
    endSoundFor.current = view.gameNumber;
    if (view.winnerSide !== null && mySide(view.players, me) === view.winnerSide) sfx.win();
    else if (mine) sfx.lose();
  }, [view, gameOver, me, mine]);

  // ── server notices ("not your turn"...) and their end
  useEffect(() => {
    if (!session.error) return;
    setToast({ id: Date.now(), text: DOMINO_ERROR_LABEL[session.error] ?? "Ação não permitida." });
    session.clearError();
  }, [session]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast((cur) => (cur?.id === toast.id ? null : cur)), 2600);
    return () => clearTimeout(t);
  }, [toast]);
  // The picked tile stopped being playable (the turn moved on): drop the choice.
  useEffect(() => {
    if (selected !== null && !view?.legal.some((m) => m.tile === selected)) setSelected(null);
  }, [selected, view?.legal]);

  const hand = useMemo(() => [...(view?.hand ?? [])].sort(compareTiles), [view?.hand]);
  const legalSet = useMemo(() => new Set((view?.legal ?? []).map((m) => m.tile)), [view?.legal]);

  if (!view) return null;

  const players = view.players;
  const n = players.length;
  const teams = n === 4;
  const spectator = !mine;
  const seats = spectator ? players.map((_, seat) => ({ seat, position: "across" as SeatPosition })) : seatPositions(n, mySeat);
  const positionOf = (seat: number): SeatPosition | "me" | null => (seat === mySeat ? "me" : (seats.find((s) => s.seat === seat)?.position ?? null));
  const partner = mySeat === -1 ? null : partnerSeat(n, mySeat);
  const hasOtherHumans = players.some((p) => !p.bot && p.id !== me);
  const revealed = view.revealed;

  // The newest tile on the line flies in from whoever played it.
  const lastPlay = [...view.events].reverse().find((e) => e.t === "play");
  const enter = lastPlay && lastPlay.t === "play" ? { tile: lastPlay.tile, ...flyFrom(positionOf(players.findIndex((p) => p.id === lastPlay.p))) } : null;

  const pick = (tile: number) => {
    sfx.unlock();
    if (!myTurn) return;
    const move = view.legal.find((m) => m.tile === tile);
    if (!move) return;
    if (needsSideChoice(move.sides, view.ends)) {
      setSelected((cur) => (cur === tile ? null : tile));
      sfx.select();
      return;
    }
    setSelected(null);
    session.send({ type: "play", tile, side: view.ends ? move.sides[0] : undefined });
  };
  const chooseEnd = (side: Side) => {
    if (selected === null) return;
    session.send({ type: "play", tile: selected, side });
    setSelected(null);
  };
  const selectedMove = selected === null ? null : view.legal.find((m) => m.tile === selected);
  const choosing = selectedMove && needsSideChoice(selectedMove.sides, view.ends) ? { left: selectedMove.sides.includes("left"), right: selectedMove.sides.includes("right") } : null;

  // ── status line
  let statusText = "";
  let statusTone = "text-white";
  const result = view.result;
  if (gameOver && view.winnerSide !== null) statusText = `${sideName(players, view.winnerSide, me)} ${teams ? "venceram" : "venceu"} a partida!`;
  else if (phase === "hand_over" && result) {
    statusTone = "text-yellow-300";
    statusText = result.kind === "batida" ? `${result.playerId === me ? "Você" : (players.find((p) => p.id === result.playerId)?.name ?? "Alguém")} ${FINISH_TITLE[result.finish]}` : "Trancou!";
  } else if (myTurn) {
    statusTone = "text-yellow-300";
    if (choosing) statusText = "Escolha a ponta: toque numa das pontas acesas";
    else if (view.chain.length === 0 && view.legal.length === 1 && view.handNumber === 1) statusText = `Sua vez: comece com a ${isDouble(view.legal[0].tile) ? "" : "pedra "}${tileLabel(view.legal[0].tile)}`;
    else if (view.legal.length > 0) statusText = "Sua vez: jogue uma pedra";
    else if (view.canDraw) statusText = "Nenhuma pedra encaixa: compre do dorme";
    else statusText = "Nenhuma pedra encaixa: você passa ✋";
  } else if (current) statusText = `Vez de ${current.name}`;
  if (toast) {
    statusText = toast.text;
    statusTone = "text-red-300";
  }

  const sides = Array.from({ length: sideCount(n) }, (_, i) => i);
  const matchDecided = view.scores.some((s) => s >= view.target);

  return (
    <>
      <div className="relative flex min-h-0 flex-1 flex-col gap-1.5" onPointerDownCapture={() => sfx.unlock()}>
        {/* top bar */}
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
              exit={{ y: 8, opacity: 0, transition: { duration: 0.12 } }}
              transition={{ duration: 0.18 }}
              data-domino-status=""
            >
              {statusText}
            </motion.p>
          </AnimatePresence>
        </div>

        {/* stage */}
        <div className="dom-stage">
          <div className="dom-layout">
            {/* the other players, around the table (the partner across) */}
            <div className="dom-opp">
              {seats.map(({ seat, position }) => (
                <SeatTile
                  key={players[seat].id}
                  player={players[seat]}
                  position={spectator ? null : position}
                  color={teams ? TEAM_COLOR[seat % 2] : playerColor(players, players[seat].id)}
                  isTurn={phase === "playing" && view.turn === seat}
                  partner={partner === seat}
                  revealed={revealed?.[players[seat].id] ?? null}
                  view={view}
                  emojis={session.emojis.filter((e) => e.fromPlayerId === players[seat].id)}
                />
              ))}
            </div>

            {/* score */}
            <div className="dom-score" data-domino-score="">
              <div className="dom-sides">
                {sides.map((side) => {
                  const isMine = !spectator && mySide(players, me) === side;
                  return (
                    <div
                      key={side}
                      className={`dom-side ${isMine ? "bg-white/10" : "bg-black/40"}`}
                      style={{ borderLeftColor: sideColor(players, side) }}
                      data-side={side}
                      data-points={view.scores[side] ?? 0}
                    >
                      <span className="min-w-0 flex-1 truncate">{sideName(players, side, me)}</span>
                      <span className="text-base font-black tabular-nums text-white">
                        <ScoreDelta value={view.scores[side] ?? 0} tone="good" />
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="dom-meta">
                <span>até {view.target}</span>
                <span>mão {Math.max(1, view.handNumber)}</span>
                {n < 4 && <span data-domino-boneyard={view.boneyard}>dorme: {view.boneyard}</span>}
              </p>
            </div>

            {/* the table with the line */}
            <div className="dom-table">
              <DominoChain chain={view.chain} start={view.start} choosing={choosing} onEnd={chooseEnd} enter={enter} />
              {view.chain.length === 0 && phase === "playing" && (
                <p className="pointer-events-none absolute inset-0 flex items-center justify-center p-4 text-center text-sm font-bold text-white/45">
                  {current ? `${current.id === me ? "Você abre" : `${current.name} abre`} a mão` : ""}
                </p>
              )}
              <AnimatePresence>
                {(phase === "hand_over" || gameOver) && result && (
                  <motion.div
                    key={`result-${view.handNumber}`}
                    className="dom-result"
                    data-domino-result={result.kind === "batida" ? result.finish : "trancou"}
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.15 } }}
                  >
                    <div className="dom-resultcard">
                      <ResultBanner view={view} me={me} decided={matchDecided} />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* my hand */}
            <div className="dom-hand">
              {spectator ? (
                <p className="py-3 text-center text-sm font-bold text-zinc-300">Você está assistindo</p>
              ) : (
                <>
                  <div className="dom-handbar">
                    {myTurn && <span className="rounded-full bg-yellow-400/20 px-2.5 py-0.5 text-xs font-black uppercase tracking-wide text-yellow-300">Sua vez</span>}
                    <span className="text-xs font-bold text-zinc-300">
                      Sua mão: {hand.length} {hand.length === 1 ? "pedra" : "pedras"}
                    </span>
                    {view.canDraw && (
                      <Button size="sm" onClick={() => session.send({ type: "draw" })} className="h-7 bg-amber-500 px-3 font-black text-black hover:bg-amber-400" data-domino-draw="">
                        Comprar ({view.boneyard} no dorme)
                      </Button>
                    )}
                    {view.autoPass && <span className="text-xs font-black text-orange-300">Sem jogada: passando ✋</span>}
                    {choosing && (
                      <button type="button" onClick={() => setSelected(null)} className="flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-xs font-bold text-white hover:bg-white/20">
                        <X className="h-3 w-3" /> trocar de pedra
                      </button>
                    )}
                    <AnimatePresence>
                      {session.emojis
                        .filter((e) => e.fromPlayerId === me)
                        .map((e) => (
                          <motion.span
                            key={e.id}
                            className="pointer-events-none absolute -top-6 left-1/2 text-3xl"
                            initial={{ y: 0, opacity: 0, scale: 0.4 }}
                            animate={{ y: -46, opacity: [0, 1, 1, 0], scale: 1.3 }}
                            exit={{ opacity: 0, transition: { duration: 0.15 } }}
                            transition={{ duration: 2, ease: "easeOut" }}
                          >
                            {e.emoji}
                          </motion.span>
                        ))}
                    </AnimatePresence>
                  </div>
                  <DominoHand hand={hand} legal={legalSet} myTurn={myTurn} selected={selected} onPick={pick} />
                </>
              )}
            </div>

            {/* feed (wide screens only; elsewhere, the button in the top bar) */}
            <div className="dom-feed">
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
              exit={{ opacity: 0, y: -6, transition: { duration: 0.12 } }}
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

      {/* end of the match */}
      <AnimatePresence>
        {gameOver && view.standings && (
          <GameOverPanel
            key="game-over"
            headline={dominoHeadline(players, view.standings, view.winnerSide, mine ? me : null)}
            myStats={myChips(view.standings.find((s) => s.playerId === me))}
            rows={view.standings.map((s) => ({
              id: s.playerId,
              name: s.name,
              color: teams ? TEAM_COLOR[s.side] : playerColor(players, s.playerId),
              detail: resultLabel(s),
              stats: standingLine(s),
              isMe: s.playerId === me,
            }))}
            actions={[
              ...(!spectator ? [{ label: players.filter((p) => !p.bot).length === 1 ? "Jogar de novo" : "Voltar para a sala", onClick: session.playAgain, primary: true }] : []),
              { label: "Sair", onClick: onExit, icon: <LogOut className="h-4 w-4" /> },
            ]}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>{showRules && <DominoRulesDialog onClose={() => setShowRules(false)} />}</AnimatePresence>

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
              <p className="mb-4 text-sm text-zinc-400">{spectator ? "Você deixa de assistir a esta sala." : "Um bot joga as suas pedras até você voltar. A partida fica salva na sala."}</p>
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

// ── End of hand banner ──────────────────────────────────────────────────────

export function ResultBanner({ view, me, decided }: { view: DominoView; me: string; decided: boolean }) {
  const r = view.result;
  if (!r) return null;
  const players = view.players;
  const teams = players.length === 4;
  if (r.kind === "batida") {
    const who = r.playerId === me ? "Você" : (players.find((p) => p.id === r.playerId)?.name ?? "Alguém");
    return (
      <>
        <p className="text-2xl font-black text-white sm:text-3xl">
          🏁 {who} {FINISH_TITLE[r.finish]}
        </p>
        <p className="text-sm font-bold text-yellow-300">
          {FINISH_LABEL[r.finish]}: +{pointsText(r.points)}
          {teams ? ` pra ${sideName(players, r.side, me)}` : ""}
        </p>
        <p className="text-xs text-zinc-300">{decided ? "Fim da partida!" : "A próxima mão já vai começar…"}</p>
      </>
    );
  }
  return (
    <>
      <p className="text-2xl font-black text-white sm:text-3xl">🔒 Trancou!</p>
      <p className="text-sm text-zinc-200">
        Pontos na mão:{" "}
        {r.sums.map((sum, side) => (
          <span key={side} className="mx-1 font-black" style={{ color: sideColor(players, side) }}>
            {sideName(players, side, me)} {sum}
          </span>
        ))}
      </p>
      <p className="text-sm font-bold text-yellow-300">{r.side === null ? "Empate, ninguém pontua." : `+${pointsText(r.points)} pra ${sideName(players, r.side, me)}`}</p>
      <p className="text-xs text-zinc-300">{decided ? "Fim da partida!" : "A próxima mão já vai começar…"}</p>
    </>
  );
}

// ── Another player around the table ─────────────────────────────────────────

function SeatTile({
  player,
  position,
  color,
  isTurn,
  partner,
  revealed,
  view,
  emojis,
}: {
  player: DominoPlayerView;
  position: SeatPosition | null;
  color: string;
  isTurn: boolean;
  partner: boolean;
  revealed: number[] | null;
  view: DominoView;
  emojis: { id: string; emoji: string }[];
}) {
  const away = !player.bot && !player.connected;
  // What they just did (only the last action): a pass or tiles drawn.
  const last = view.events.find((e): e is Extract<DominoEvent, { t: "pass" | "draw" }> => (e.t === "pass" || e.t === "draw") && e.p === player.id);
  const backs = Math.min(player.tiles, 7);
  return (
    <motion.div
      className="dom-seat relative rounded-xl border bg-black/70"
      data-domino-player={player.id}
      data-position={position ?? ""}
      data-tiles={player.tiles}
      style={{
        // longhands (not `borderColor`): mixing the shorthand and one side makes React warn on rerender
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
        {player.bot ? (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-emerald-950">
            <Bot className="h-3.5 w-3.5" />
          </span>
        ) : (
          <PlayerAvatar avatarUrl={player.avatarUrl} name={player.name} className="h-6 w-6 shrink-0 text-[0.6rem]" />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.72rem] font-bold leading-tight text-white">{player.name}</p>
          <p className="truncate text-[0.6rem] leading-tight text-zinc-400">
            {partner ? <span className="font-black uppercase text-amber-300">parceiro</span> : away ? "desconectado" : player.bot ? BOT_LEVEL_LABEL[player.bot] : " "}
          </p>
        </div>
        <span className="shrink-0 text-sm font-black tabular-nums text-white">
          <ScoreDelta value={player.tiles}>{(k) => <>×{k}</>}</ScoreDelta>
        </span>
      </div>
      <div className="dom-seattiles" data-revealed={revealed ? "true" : "false"} aria-label={revealed ? `Pedras de ${player.name}` : `${player.tiles} pedras na mão`}>
        {revealed
          ? revealed.map((t) => (
              <div key={t} className="dom-seattile">
                <DominoTileView a={tileOf(t).a} b={tileOf(t).b} vertical />
              </div>
            ))
          : Array.from({ length: backs }).map((_, i) => (
              <div key={i} className="dom-seattile">
                <DominoTileView a={0} b={0} vertical back />
              </div>
            ))}
      </div>
      <AnimatePresence>
        {last && (
          <motion.span
            key={`${view.eventSeq}-${last.t}`}
            className="pointer-events-none absolute -top-2 right-1 z-10 rounded-full bg-zinc-900 px-1.5 py-0.5 text-[0.6rem] font-black text-orange-300 ring-1 ring-white/15"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
          >
            {last.t === "pass" ? "passou ✋" : `comprou ${last.n}`}
          </motion.span>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {emojis.map((e) => (
          <motion.span
            key={e.id}
            className="pointer-events-none absolute left-1/2 top-0 z-50 text-2xl"
            initial={{ y: 0, opacity: 0, scale: 0.4 }}
            animate={{ y: -34, opacity: [0, 1, 1, 0], scale: 1.3 }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            transition={{ duration: 2, ease: "easeOut" }}
          >
            {e.emoji}
          </motion.span>
        ))}
      </AnimatePresence>
    </motion.div>
  );
}
