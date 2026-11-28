"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import {
  GameState,
  handleBet,
  handlePlayCard,
  voteToEndMatch,
  ShuffleStyle,
} from "@/lib/game/state-machine";
import { PlayerPresence } from "./RoomManager";
import { PlayerAvatar } from "./PlayerAvatar";
import { FeedHistoryButton, FeedList } from "@/components/feed/EventFeed";
import { GameOverPanel } from "@/components/GameOverPanel";
import { resultHeadline } from "@/lib/gameResult";
import { useTurnAlert } from "@/lib/useTurnAlert";
import { ActiveArrow, ActiveBadge } from "./ActiveIndicators";
import { BetMeter } from "./BetMeter";
import { ScoreDelta } from "./ScoreDelta";
import { sfx } from "./sfx";
import { useFodinhaFeed } from "./useFodinhaFeed";
import { HandCard } from "./HandCard";
import { PlayingCard, TABLE_BG } from "./PlayingCard";
import { ShufflePanel } from "./ShufflePanel";
import { Card as GameCard, getWinningCardIndex } from "@/lib/game/rules";
import { isHiddenCard } from "@/lib/game/view";
import { ClientMessage, ServerMessage } from "@/lib/game/party-protocol";
import { usePartySocket } from "partysocket/react";
import { partyHost } from "@/lib/services";
import { motion, AnimatePresence, LayoutGroup } from "framer-motion";
import { SmilePlus, LogOut, Flag, WifiOff, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/components/ThemeProvider";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

const SHUFFLE_TYPE_LABELS: Record<string, string> = {
  cut: "✂️ Cortar",
  riffle: "🎴 Riffle",
  overhand: "🤌 Pilha",
  lucas: "👑 Supremo do Lucas",
};

const DISCONNECT_WAIT_MS = 5 * 60 * 1000;
// How long the last trick of the round stays still on the table (without flying to the
// winner) before the scoreboard shows up, giving time to see what was played.
// (The hold of tricks IN THE MIDDLE of the round is decided by the server, party/server.ts,
// and the client only reacts to what it sends, with no need for its own timer.)
const LAST_TRICK_REVEAL_MS = 3000;

interface GameBoardProps {
  roomId: string;
  playerName: string;
  initialPlayers: PlayerPresence[];
}

interface TrickResult {
  winnerId: string;
  cards: { playerId: string; card: GameCard }[];
  // Path of the flying trick (px, relative to the table): table center -> box of
  // whoever won. Measured at the moment the trick closes, not during render.
  path: { from: { x: number; y: number }; to: { x: number; y: number } } | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// GameBoard: the room server (party/server.ts) is the only
// authority: it applies every action, persists to Postgres (rooms.state) and
// broadcasts the result to everyone. Every client here (with no distinction of
// "host") predicts its own action locally (same pure function the
// server runs) to feel instant response, and receives the authoritative
// confirmation from the server right after.
// ─────────────────────────────────────────────────────────────────────────────
export default function GameBoard({
  roomId,
  playerName,
  initialPlayers,
}: GameBoardProps) {
  const router = useRouter();
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [emojis, setEmojis] = useState<{ id: string; emoji: string; fromPlayerId: string }[]>([]);
  const [trickResult, setTrickResult] = useState<TrickResult | null>(null);
  const { feed, roundStats } = useFodinhaFeed(gameState, playerName);
  const [soundOn, setSoundOn] = useState(true);
  // localStorage only exists in the browser: read after mount so it doesn't diverge from the server HTML.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setSoundOn(sfx.isEnabled()), []);
  // Order in which I chose to arrange my own hand (by dragging), purely
  // visual/local, not a game rule. Stores "suit+value" (there is only one
  // copy of each card in the deck, so this is already a unique and stable key
  // even when the card's real index changes because of other plays).
  const [handOrderKeys, setHandOrderKeys] = useState<string[]>([]);
  // Where to drop a dragged card to play it (the table), measured via ref
  // to compare with the finger/mouse position at the end of the drag.
  const tableDropRef = useRef<HTMLDivElement>(null);
  // Whole table (opponents + table cell) and each player's boxes: the trick
  // flying to the winner aims at the MEASURED position of their seat, not a calculation.
  const mesaRef = useRef<HTMLDivElement>(null);
  const myBoxRef = useRef<HTMLDivElement>(null);
  const seatElRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const handRowRef = useRef<HTMLDivElement>(null);
  const handCardElRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const registerHandCardRef = useCallback((key: string, el: HTMLDivElement | null) => {
    if (el) handCardElRefs.current.set(key, el);
    else handCardElRefs.current.delete(key);
  }, []);
  // Drops a dragged card outside the table: reorders the hand to the position
  // closest to where it was dropped (compares with the center of the other cards).
  const handleHandReorder = useCallback((key: string, dropClientX: number) => {
    setHandOrderKeys((prev) => {
      const others = prev.filter((k) => k !== key);
      let insertAt = others.length;
      for (let i = 0; i < others.length; i++) {
        const el = handCardElRefs.current.get(others[i]);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (dropClientX < rect.left + rect.width / 2) {
          insertAt = i;
          break;
        }
      }
      others.splice(insertAt, 0, key);
      return others;
    });
  }, []);

  // Syncs handOrderKeys with the current cards in my hand: keeps the
  // order I chose for the cards that are still there, drops the ones I already played,
  // and puts new cards (from a new deal) at the end, never resetting the whole order
  // just because one card was played.
  useEffect(() => {
    const myCards = gameState?.players.find((p) => p.name === playerName)?.cards ?? [];
    const keys = myCards.map((c) => `${c.suit}-${c.value}`);
    setHandOrderKeys((prev) => {
      const kept = prev.filter((k) => keys.includes(k));
      const additions = keys.filter((k) => !kept.includes(k));
      if (kept.length === prev.length && additions.length === 0) return prev;
      return [...kept, ...additions];
    });
  }, [gameState, playerName]);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [disconnectTimer, setDisconnectTimer] = useState<{
    startedAt: number;
    dismissed: boolean;
    paused: boolean;
    pausedAt: number | null;
    pausedMsTotal: number;
  } | null>(null);
  const [now, setNow] = useState(() => Date.now()); // updated once per second by the disconnection counter
  const [shuffleAnnouncement, setShuffleAnnouncement] = useState<{ dealerName: string; label: string } | null>(null);
  const { theme } = useTheme();

  // Real viewport width, only to decide the radius of the opponents' ellipse
  // (see below): on narrow screens a large X radius pushes the left/right seats
  // off the screen, since the avatar box has a minimum
  // width that does not shrink with the screen.
  const [viewportWidth, setViewportWidth] = useState(0);
  useEffect(() => {
    const update = () => setViewportWidth(window.innerWidth);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  // Always the latest version of initialPlayers, to use inside broadcast
  // callbacks (whose closure was created a while ago) without having to re-register
  // the channel listeners every time presence changes.
  const initialPlayersRef = useRef(initialPlayers);
  useEffect(() => {
    initialPlayersRef.current = initialPlayers;
  }, [initialPlayers]);

  // How many of the given players are connected now (live presence).
  // Used to decide the majority for the vote to end the match.
  const countConnected = useCallback((players: { id: string }[]) => {
    const connectedIds = new Set(initialPlayersRef.current.map((p) => p.id));
    return players.filter((p) => connectedIds.has(p.id)).length;
  }, []);

  // Unique key per round so layoutId doesn't conflict across rounds
  const roundKey = gameState?.currentRoundCards ?? 0;

  // When entering 'round_end', holds the table (showing the last trick, still)
  // for LAST_TRICK_REVEAL_MS before releasing the scoreboard, on every client,
  // not just the host, since everyone receives the same final trick via sync.
  const [scoreboardReady, setScoreboardReady] = useState(false);
  useEffect(() => {
    if (gameState?.phase !== "round_end") {
      setScoreboardReady(false);
      return;
    }
    const t = setTimeout(() => setScoreboardReady(true), LAST_TRICK_REVEAL_MS);
    return () => clearTimeout(t);
  }, [gameState?.phase]);

  const myId = playerName;

  // Applies handlePlayCard locally and, if that closes a trick, builds the
  // trickResult (holds the trick on screen / blocks clicks via the guard
  // `!trickResult` in isMyTurn, further below), used both by the optimistic
  // prediction of whoever played (below) and by the "trick_result" message that
  // the server sends to everyone (including whoever already predicted; if it matched,
  // nothing changes visually). trickResult is cleared when the authoritative
  // "state" from the server arrives (see onMessage), not by a local timer,
  // so it never gets out of sync with the real hold the server is doing.
  // Table center -> center of the box of whoever won the trick, in px relative to the
  // table. Opponents have an entry in seatElRefs; I don't, so it falls back to my box.
  const measureTrickPath = useCallback((winnerId: string): TrickResult["path"] => {
    const mesa = mesaRef.current;
    const table = tableDropRef.current;
    if (!mesa || !table) return null;
    const m = mesa.getBoundingClientRect();
    const center = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2 - m.left, y: r.top + r.height / 2 - m.top };
    };
    const from = center(table);
    const winnerEl = seatElRefs.current.get(winnerId) ?? myBoxRef.current;
    return { from, to: winnerEl ? center(winnerEl) : from };
  }, []);

  const applyPlayCardWithTrickReveal = useCallback((prev: GameState, playerId: string, cardIndex: number) => {
    const next = handlePlayCard(prev, playerId, cardIndex);
    const trickJustEnded =
      prev.tableCards.length === prev.players.length - 1 && next.tableCards.length === 0;

    if (trickJustEnded && prev.vira) {
      const lastCard = prev.players.find((p) => p.id === playerId)?.cards[cardIndex];
      if (lastCard) {
        const completedCards = [...prev.tableCards, { playerId, card: lastCard }];
        const winIdx = getWinningCardIndex(completedCards.map((tc) => tc.card), prev.vira);
        const winnerId = completedCards[winIdx]?.playerId;
        if (winnerId) setTrickResult({ winnerId, cards: completedCards, path: measureTrickPath(winnerId) });
      }
    }

    return next;
  }, [measureTrickPath]);

  // ── Floating emoji (from sender's portrait to table center, then fades) ──
  const addFloatingEmoji = useCallback((emoji: string, fromPlayerId: string) => {
    const id = Math.random().toString();
    setEmojis((prev) => [...prev, { id, emoji, fromPlayerId }]);
    setTimeout(() => setEmojis((prev) => prev.filter((e) => e.id !== id)), 1800);
  }, []);

  // ── Connection to the room server (party/server.ts), the only authority ─────
  // Each client (with no distinction of "host") sends its action and gets back
  // the authoritative result through that same connection. The Supabase
  // access token goes as a query param so the server can verify who you really are
  // before accepting any message (see onConnect in party/server.ts).
  const socket = usePartySocket({
    host: partyHost(),
    // Fodinha is the Worker's "Main" binding (/parties/main/<room>).
    party: "main",
    room: roomId,
    query: async () => {
      const { data } = await supabase.auth.getSession();
      return { token: data.session?.access_token ?? "", playerId: myId };
    },
    onOpen: () => {
      // Always tries to create the match on connecting; if the room already has one
      // running, the server simply ignores it (idempotent); this is how
      // any player can "start" without needing an elected host.
      socket.send(
        JSON.stringify({
          type: "start_game",
          players: initialPlayersRef.current.map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatarUrl })),
        } satisfies ClientMessage)
      );
    },
    onMessage: (event) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.type === "state") {
        setGameState(message.state);
        setTrickResult(null);
      } else if (message.type === "trick_result") {
        setTrickResult({ winnerId: message.winnerId, cards: message.cards, path: measureTrickPath(message.winnerId) });
      } else if (message.type === "emoji") {
        // Already added optimistically at click time, on my own client.
        if (message.fromPlayerId === playerName) return;
        addFloatingEmoji(message.emoji, message.fromPlayerId);
      } else if (message.type === "shuffle_announce") {
        setShuffleAnnouncement({ dealerName: message.dealerName, label: message.label });
        setTimeout(
          () => setShuffleAnnouncement((cur) => (cur?.dealerName === message.dealerName ? null : cur)),
          4000
        );
      }
    },
  });

  const send = useCallback((message: ClientMessage) => socket.send(JSON.stringify(message)), [socket]);

  // ── Disconnect detection: who is in the game but vanished from live presence ──
  const connectedIds = new Set(initialPlayers.map((p) => p.id));
  const missingPlayers = gameState ? gameState.players.filter((p) => !connectedIds.has(p.id)) : [];
  const missingKey = missingPlayers.map((p) => p.id).sort().join(",");

  useEffect(() => {
    if (missingKey) {
      setDisconnectTimer((prev) => prev ?? { startedAt: Date.now(), dismissed: false, paused: false, pausedAt: null, pausedMsTotal: 0 });
    } else {
      setDisconnectTimer(null);
    }
  }, [missingKey]);

  useEffect(() => {
    if (!disconnectTimer || disconnectTimer.dismissed) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [disconnectTimer]);

  const toggleDisconnectPause = () => {
    setDisconnectTimer((prev) => {
      if (!prev) return prev;
      if (prev.paused) {
        // Resumes: adds the time spent paused to the total already accumulated.
        return {
          ...prev,
          paused: false,
          pausedAt: null,
          pausedMsTotal: prev.pausedMsTotal + (Date.now() - (prev.pausedAt ?? Date.now())),
        };
      }
      return { ...prev, paused: true, pausedAt: Date.now() };
    });
  };

  const disconnectElapsedMs = disconnectTimer
    ? (disconnectTimer.paused ? (disconnectTimer.pausedAt ?? now) : now) - disconnectTimer.startedAt - disconnectTimer.pausedMsTotal
    : 0;
  const disconnectMsRemaining = disconnectTimer ? Math.max(0, DISCONNECT_WAIT_MS - disconnectElapsedMs) : 0;
  const showDisconnectOverlay =
    !!gameState &&
    missingPlayers.length > 0 &&
    !!disconnectTimer &&
    !disconnectTimer.dismissed &&
    disconnectMsRemaining > 0 &&
    ["shuffling", "betting", "playing"].includes(gameState.phase);

  // ── "Sua vez" (shuffle, bet or play): sound and, with the tab hidden, the tab title blinks ──
  const meNow = gameState?.players.find((p) => p.name === playerName);
  const meActiveNow =
    !!gameState &&
    !!meNow &&
    (gameState.phase === "shuffling"
      ? gameState.players[gameState.dealerIndex]?.id === meNow.id
      : gameState.phase === "betting" || gameState.phase === "playing"
        ? gameState.players[gameState.currentPlayerIndex]?.id === meNow.id
        : false);
  useTurnAlert(meActiveNow, "Sua vez!");
  const turnKey = gameState ? `${gameState.phase}:${gameState.currentRoundCards}:${gameState.currentPlayerIndex}:${gameState.tableCards.length}` : "";
  useEffect(() => {
    if (meActiveNow && !document.hidden) sfx.yourTurn();
  }, [turnKey, meActiveNow]);

  // ── Guard: waiting for state ─────────────────────────────────────────────
  if (!gameState) {
    return (
      <div className="text-white flex flex-col items-center justify-center flex-1 gap-4">
        <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
          className="w-10 h-10 border-4 border-red-500 border-t-transparent rounded-full" />
        <span className="text-zinc-400">Carregando a mesa...</span>
      </div>
    );
  }

  // ── Round end scoreboard (shown 3s, then auto-advances) ──────────────────
  // Before that, gameState.phase is already "round_end" but scoreboardReady is not yet;
  // in that interval it falls to the main render, which shows the last trick still
  // on the table (see LAST_TRICK_REVEAL_MS above).
  if (gameState.phase === "round_end" && scoreboardReady) {
    const sorted = [...gameState.players].sort((a, b) => a.score - b.score);
    return (
      <div className="flex flex-col items-center justify-center flex-1 text-white space-y-6">
        <motion.h2 initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring" }}
          className="text-4xl font-black text-yellow-400">
          🃏 FIM DO ROUND {gameState.currentRoundCards}
        </motion.h2>
        <p className="text-zinc-400 text-sm">Próximo round em 3 segundos...</p>
        <div className="bg-zinc-900 p-6 rounded-2xl border border-zinc-800 w-full max-w-md shadow-2xl space-y-3">
          <h3 className="text-lg font-bold text-zinc-300 text-center mb-4">PLACAR PARCIAL</h3>
          {sorted.map((p, idx) => {
            const acertou = p.bet !== null && p.bet === p.tricks;
            return (
              <motion.div key={p.id} initial={{ x: -30, opacity: 0 }} animate={{ x: 0, opacity: 1 }}
                transition={{ delay: idx * 0.1 }}
                className="flex justify-between items-center bg-zinc-950 p-3 rounded-xl border border-zinc-800/50">
                <div className="flex items-center gap-3">
                  <span className="text-xl font-black text-zinc-600">#{idx + 1}</span>
                  <div>
                    <div className="font-bold text-white">{p.name} {p.name === playerName ? "(Você)" : ""}</div>
                    <div className="text-xs text-zinc-500">
                      Apostou {p.bet} · Fez {p.tricks} · {acertou ? "✅ Acertou!" : `❌ Errou +${Math.abs((p.bet ?? 0) - p.tricks)}pts`}
                    </div>
                  </div>
                </div>
                <span className={`text-xl font-bold ${idx === 0 ? "text-green-400" : "text-red-400"}`}>
                  <ScoreDelta value={p.score} from={p.score - Math.abs(p.bet !== null && p.bet !== p.tricks ? p.bet - p.tricks : 0)}>
                    {(shown) => <>💀 {shown}</>}
                  </ScoreDelta>
                </span>
              </motion.div>
            );
          })}
        </div>
      </div>
    );
  }

  // ── Game over screen ─────────────────────────────────────────────────────
  if (gameState.phase === "game_over") {
    const sorted = [...gameState.players].sort((a, b) => a.score - b.score);
    const meOver = sorted.find((p) => p.name === playerName);
    // Only shows the hit rate if this client saw (almost) all the rounds; whoever reloaded midway has half numbers.
    const sawAllRounds = roundStats.rounds > 0 && roundStats.rounds >= gameState.currentRoundCards - 1;
    const hitsLine = (name: string) => (sawAllRounds ? `✅ acertou ${roundStats.hits[name] ?? 0} de ${roundStats.rounds} rodadas` : "");
    return (
      <div className="flex flex-col items-center justify-center flex-1">
        <GameOverPanel
          headline={resultHeadline(sorted.map((p) => ({ id: p.id, name: p.name })), sorted[0]?.id ?? null, meOver?.id ?? null)}
          myStats={meOver && sawAllRounds ? [hitsLine(meOver.name), `💀 ${meOver.score} pts no total`] : []}
          rows={sorted.map((p) => ({
            id: p.id,
            name: p.name,
            detail: `${p.score} pts`,
            stats: hitsLine(p.name),
            isMe: p.name === playerName,
          }))}
          actions={[
            {
              label: "Começar Nova Partida",
              primary: true,
              onClick: () =>
                send({
                  type: "start_game",
                  players: initialPlayers.map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatarUrl })),
                }),
            },
            { label: "Voltar ao Menu", onClick: () => router.push("/lobby/fodinha"), icon: <LogOut className="w-4 h-4" /> },
          ]}
        />
      </div>
    );
  }


  // ── Derived state ────────────────────────────────────────────────────────
  const me = gameState.players.find((p) => p.name === playerName);
  const others = gameState.players.filter((p) => p.name !== playerName);
  // With 4+ opponents the avatars/gap shrink more, to fit more people per
  // row and need fewer (or no) line breaks, on both mobile and desktop.
  const manyOpponents = others.length >= 4;
  const isBlindRound = gameState.currentRoundCards === 1;
  // Quorum of the vote to end: half of whoever is CONNECTED right now, not of the whole table.
  // (uses the initialPlayers prop directly, not the ref: this is render, not an async callback)
  const connectedIdsForQuorum = new Set(initialPlayers.map((p) => p.id));
  const endVoteQuorum = Math.ceil(gameState.players.filter((p) => connectedIdsForQuorum.has(p.id)).length / 2);
  const isMyTurn =
    gameState.phase === "playing" &&
    gameState.players[gameState.currentPlayerIndex]?.name === playerName &&
    // While the animation of the previous trick is still on screen (it only exists on the
    // host's client, which is the one that updates the state locally right away, without
    // waiting for the broadcast), don't allow clicking another card yet.
    !trickResult;

  // Who is active now and what that person is doing: covers the 3 phases
  // with a player whose turn it is (shuffle/bet/play), to give the same highlight
  // to everyone (including myself betting, who used to have no marker).
  const activePlayerId =
    gameState.phase === "shuffling" ? gameState.players[gameState.dealerIndex]?.id
    : gameState.phase === "betting" || gameState.phase === "playing" ? gameState.players[gameState.currentPlayerIndex]?.id
    : null;
  const activeActionLabel =
    gameState.phase === "shuffling" ? "🔀 Embaralhando"
    : gameState.phase === "betting" ? "💭 Apostando"
    : gameState.phase === "playing" ? "🎯 Escolhendo"
    : null;
  const isMeActive = !!me && activePlayerId === me.id;

  let winningTableCardIndex = -1;
  if (gameState.tableCards.length > 0 && gameState.vira) {
    winningTableCardIndex = getWinningCardIndex(
      gameState.tableCards.map((tc) => tc.card),
      gameState.vira
    );
  }

  const isNarrowScreen = viewportWidth > 0 && viewportWidth < 640;
  const TABLE_CARD_SCALE = isNarrowScreen ? 0.75 : 0.6;

  // Seats in a GRID, not in an ellipse with absolute positioning: top row +
  // left/right column beside the table. Each thing gets its own
  // cell, so nothing can overlap anything (the ellipse used to throw the top
  // seat's box right on top of the table circle). Play order is still
  // clockwise on screen: me (bottom) → left (bottom to top) → top (from
  // left to right) → right (top to bottom). On a phone nobody fits beside the table,
  // so everyone goes to the top row.
  const myIndex = gameState.players.findIndex((pl) => pl.name === playerName);
  const othersInPlayOrder = gameState.players
    .map((_, i) => gameState.players[(myIndex + 1 + i) % gameState.players.length])
    .filter((p) => p.name !== playerName);
  const sideSeatCount = isNarrowScreen || othersInPlayOrder.length < 3 ? 0 : Math.floor((othersInPlayOrder.length - 1) / 2);
  const leftSeats = othersInPlayOrder.slice(0, sideSeatCount);
  const topSeats = othersInPlayOrder.slice(sideSeatCount, othersInPlayOrder.length - sideSeatCount);
  const rightSeats = othersInPlayOrder.slice(othersInPlayOrder.length - sideSeatCount);


  // Sizes (rem) of the fan of card backs / peeked card in the opponents' boxes.
  // Each back is positioned in the hand (left = i * step), inside a wrapper of
  // the ALREADY reduced size: `scale` alone does not shrink the space reserved in the
  // layout, and the old fan reserved ~350px of width on desktop.
  const seatCardW = isNarrowScreen ? 4.32 : 7.2;
  const seatCardH = isNarrowScreen ? 5.76 : 10.08;
  const fanScale = isNarrowScreen ? 0.4 : 0.45;
  const fanStep = isNarrowScreen ? 0.42 : 0.85;
  const fanMax = isNarrowScreen ? 5 : 6;
  const peekScale = isNarrowScreen ? 0.6 : 0.55;

  const renderSeat = (p: GameState["players"][number]) => {
    const isActive = activePlayerId === p.id;
    const backCount = Math.min(p.cards.length, fanMax);
    // Height of the cards area ALWAYS reserved (even with 0 cards), so the box
    // does not shrink at the end of the round and the table does not jump in size.
    const areaScale = isBlindRound ? peekScale : fanScale;
    const areaW = seatCardW * areaScale + (isBlindRound ? 0 : Math.max(0, backCount - 1) * fanStep);
    const areaH = seatCardH * areaScale;
    return (
      <div key={p.id}
        ref={(el) => { if (el) seatElRefs.current.set(p.id, el); else seatElRefs.current.delete(p.id); }}
        className="flex flex-col items-center min-w-0">
        {/* Strip above the box ("it's their turn" arrow + little piles of won
            tricks) with a fixed height, always reserved, so the box does not jump
            when the turn changes or someone wins a trick. */}
        <div className="relative h-9 sm:h-12 w-full">
          {isActive && (
            <div className="absolute bottom-0 left-1/2 -translate-x-1/2"><ActiveArrow direction="down" /></div>
          )}
          {p.wonCards.length > 0 && (
            <div className="absolute bottom-0.5 left-1/2 ml-5 sm:ml-7 flex -space-x-2.5 sm:-space-x-4">
              {p.wonCards.map((trick, i) => (
                <motion.div key={i} initial={{ scale: 0 }} animate={{ scale: 1 }}
                  className="relative shrink-0 w-[1.3rem] h-[1.73rem] sm:w-[2.16rem] sm:h-[3.03rem]">
                  {trick.map((c, cIdx) => (
                    <div key={cIdx} className="absolute top-0 left-0 origin-top-left"
                      style={{ transform: `scale(0.3) rotate(${(cIdx - trick.length / 2) * 6}deg)`, zIndex: cIdx }}>
                      <PlayingCard card={c} theme={theme} />
                    </div>
                  ))}
                </motion.div>
              ))}
            </div>
          )}
        </div>

        <div className={`relative bg-zinc-900 border rounded-lg sm:rounded-xl px-1.5 pt-2 pb-1 sm:px-3 sm:pt-3 sm:pb-2 text-center shadow-lg transition-colors w-fit max-w-full ${
          manyOpponents ? "min-w-[5rem] sm:min-w-32" : "min-w-[5.5rem] sm:min-w-40"
        } ${isActive ? "border-yellow-400 shadow-yellow-400/30" : "border-zinc-800"}`}>
          {/* "APOSTANDO/ESCOLHENDO" seal on top of the border, out of the flow, does not
              change the box height. */}
          {isActive && activeActionLabel && (
            // Solid background behind the seal: its own is translucent and let the box's yellow
            // border show through "striking" the text.
            <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-10 rounded-full bg-zinc-900">
              <ActiveBadge label={activeActionLabel} className="" />
            </div>
          )}
          <div className="flex items-center justify-center gap-1 sm:gap-1.5">
            <PlayerAvatar avatarUrl={p.avatarUrl} name={p.name}
              className={manyOpponents ? "w-4 h-4 sm:w-6 sm:h-6 text-[9px] sm:text-xs" : "w-5 h-5 sm:w-7 sm:h-7 text-[10px] sm:text-sm"} />
            <div className="font-bold text-white text-[11px] sm:text-sm whitespace-nowrap truncate max-w-[5.5rem] sm:max-w-[9rem]">{p.name}</div>
          </div>
          <div className="flex justify-center gap-x-1.5 sm:gap-x-2 text-[10px] sm:text-xs leading-tight mt-0.5 whitespace-nowrap">
            <span className="text-red-400 font-bold"><ScoreDelta value={p.score}>{(shown) => <>💀 {shown}</>}</ScoreDelta><span className="hidden sm:inline"> pts</span></span>
            <span className="text-zinc-400">✅ {p.tricks}/{p.bet ?? "?"}</span>
          </div>
          <div className="relative mx-auto mt-1" style={{ width: `${areaW}rem`, height: `${areaH}rem` }}>
            {isBlindRound
              ? p.cards.length > 0 && (
                  // Blind round: you see the others' card, just not your own.
                  <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `scale(${peekScale})` }}>
                    <PlayingCard card={p.cards[0]} theme={theme} />
                  </div>
                )
              : Array.from({ length: backCount }).map((_, i) => (
                  <div key={i} className="absolute top-0 origin-top-left"
                    style={{ left: `${i * fanStep}rem`, transform: `scale(${fanScale})` }}>
                    <PlayingCard card={p.cards[0]} hidden theme={theme} backIndex={i} />
                  </div>
                ))}
          </div>
          <div className="text-zinc-500 text-[10px] sm:text-xs leading-tight mt-0.5">🃏 {p.cards.length} cartas</div>
        </div>
      </div>
    );
  };

  // My hand, in the order I chose (handOrderKeys), not the server's
  // order. originalIndex is what must go to the state machine when playing.
  const orderedHandCards = me
    ? handOrderKeys.flatMap((key) => {
        const originalIndex = me.cards.findIndex((c) => `${c.suit}-${c.value}` === key);
        return originalIndex === -1 ? [] : [{ key, card: me.cards[originalIndex], originalIndex }];
      })
    : [];
  // Overlap between cards in the hand scales with the quantity, so up to ~13
  // fit in a single row without clipping (the 40-card deck / 3 players gives
  // at most 13 rounds): the more cards, the more they overlap.
  const handCardWRem = isNarrowScreen ? 4.32 : 7.2;
  // Reduced a little (was 22/50): the rotated fan needs an extra margin
  // beyond the "straight" width of the cards, otherwise the fan's tips
  // poke out of the viewport (the rotation pushes the top corners outward,
  // not just the horizontal overlap computed here).
  // Usable width = viewport - page padding - slack for the fan's rotation (the
  // cards at the tips rotate outward). Fixed at 18.5rem clipped the 1st card
  // on a 360px phone with 9 cards in hand.
  const handAvailableRem = Math.max(
    12,
    isNarrowScreen ? Math.min(18.5, (viewportWidth - 96) / 16) : Math.min(44, (viewportWidth - 160) / 16)
  );
  const handOverlapRem =
    orderedHandCards.length <= 1
      ? 0
      : Math.min(
          handCardWRem * 0.72,
          Math.max(handCardWRem * 0.22, handCardWRem - (handAvailableRem - handCardWRem) / (orderedHandCards.length - 1))
        );
  // A real fan (each card rotates a bit around a pivot below the
  // hand, see transformOrigin in HandCard), not just straight overlapping cards:
  // the angle per card shrinks with the quantity to never exceed ~26° from
  // tip to tip. Kept moderate on purpose: the rotation pushes the fan's tips
  // outside the "straight" width computed above, so a fan that is
  // too wide pokes out of the viewport even with handAvailableRem reduced.
  const handFanStepDeg = orderedHandCards.length > 1 ? Math.min(5, 26 / (orderedHandCards.length - 1)) : 0;

  // "Closing" rule: whoever makes the last bet of the round cannot make
  // the sum of bets equal to the number of cards: one value gets blocked.
  const isClosingBet = gameState.players.filter((p) => p.bet === null).length === 1;
  const forbiddenBet =
    gameState.phase === "betting" && isClosingBet
      ? gameState.currentRoundCards -
        gameState.players.reduce((sum, p) => sum + (p.bet ?? 0), 0)
      : null;

  // ── Action helpers ────────────────────────────────────────────────────────
  // Sends the action to the room server to be really processed AND applies the same
  // pure function to the LOCAL state right away; it is the same logic the server
  // will run, so the result is already right on screen without waiting for the
  // network round trip. When the authoritative "state" arrives (onMessage,
  // above), it just replaces the local state; nothing is persisted from
  // this prediction, so there is no data risk at all: if it matched nothing changes
  // visually, if it did not match it just corrects.
  const sendBet = (bet: number) => {
    if (!me) return;
    send({ type: "bet", playerId: me.id, bet });
    setGameState((prev) => (prev ? handleBet(prev, me.id, bet) : prev));
  };

  const sendPlayCard = (cardIndex: number) => {
    if (!isMyTurn || !me) return;
    send({ type: "play_card", playerId: me.id, cardIndex });
    // In the blind round the server doesn't tell me my own card (src/lib/game/view.ts): nothing to predict,
    // the real card arrives with the server's answer.
    if (isHiddenCard(me.cards[cardIndex])) return;
    setGameState((prev) => (prev ? applyPlayCardWithTrickReveal(prev, me.id, cardIndex) : prev));
  };

  const sendEmoji = (emoji: string) => {
    if (!me) return;
    addFloatingEmoji(emoji, me.id); // optimistic: shows up for me right away, without waiting for the broadcast
    send({ type: "emoji", emoji, fromPlayerId: me.id });
  };

  const sendEndVote = () => {
    if (!me) return;
    send({ type: "vote_end", playerId: me.id });
    setGameState((prev) => (prev ? voteToEndMatch(prev, me.id, countConnected(prev.players)) : prev));
  };

  const handleLeaveConfirmed = () => {
    router.push("/lobby/fodinha");
  };

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────────────────────
  return (
    <LayoutGroup>
      {/* min-h-0: without this a flex-1 never shrinks below the size of its
          content, and the board spilled off the screen instead of fitting in it.
          overflow-hidden on both axes: the whole page (page.tsx) is already
          h-dvh + overflow-hidden; this is the second layer, ensuring
          that nothing in here forces scroll even if something ends up a bit too
          tall (in that case it only clips, it does not overflow the screen). */}
      <div className="flex flex-col flex-1 min-h-0 justify-between relative overflow-hidden">

        {/* ── FLOATING EMOJIS: fly from whoever sent it, in to the table center ── */}
        {/* z-[60]: above the emoji picker popup (z-50), otherwise it stays hidden behind it */}
        <div className="absolute inset-0 pointer-events-none z-[60] overflow-hidden">
          {emojis.map((e) => {
            const senderIsMe = e.fromPlayerId === me?.id;
            const senderIndex = others.findIndex((p) => p.id === e.fromPlayerId);
            const startLeft = senderIsMe
              ? 50
              : senderIndex === -1
              ? 50
              : others.length > 1
              ? 15 + (senderIndex / (others.length - 1)) * 70
              : 50;
            const startTop = senderIsMe ? 92 : 10;
            return (
              <motion.div key={e.id}
                initial={{ left: `${startLeft}%`, top: `${startTop}%`, opacity: 1, scale: 0.6, x: "-50%", y: "-50%" }}
                animate={{ left: "50%", top: "50%", opacity: 0, scale: 1.8 }}
                transition={{ duration: 1.6, ease: "easeIn" }}
                className="absolute text-4xl">
                {e.emoji}
              </motion.div>
            );
          })}
        </div>

        {/* ── TOOLBAR: back to menu + vote to end ── */}
        {/* fixed (not absolute): the theme selector (ThemeSelector, mounted in the
            root layout) is positioned directly against the viewport, without inheriting
            padding from any ancestor. To stay on the same line as it (instead of
            lower down, pushed by the page/board padding),
            this one also needs to be fixed against the viewport. */}
        <div className="fixed top-1 left-1 sm:top-2 sm:left-2 z-30 flex items-center gap-1 sm:gap-2 max-w-[70vw] sm:max-w-none">
          <button
            onClick={() => setShowLeaveConfirm(true)}
            className="flex items-center gap-1 sm:gap-1.5 bg-black/50 hover:bg-black/70 border border-white/10 text-zinc-300 hover:text-white text-[10px] sm:text-xs font-bold px-2 py-1.5 sm:px-3 sm:py-2 rounded-lg sm:rounded-xl backdrop-blur-sm transition-all shrink-0">
            <LogOut className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> Menu
          </button>
          <button
            onClick={sendEndVote}
            disabled={!!me && !!gameState.endVote?.votes.includes(me.id)}
            className="flex items-center gap-1 sm:gap-1.5 bg-black/50 hover:bg-red-900/40 border border-white/10 hover:border-red-500/50 text-zinc-300 hover:text-white text-[10px] sm:text-xs font-bold px-2 py-1.5 sm:px-3 sm:py-2 rounded-lg sm:rounded-xl backdrop-blur-sm transition-all disabled:opacity-60 disabled:cursor-default min-w-0 truncate">
            <Flag className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            <span className="truncate">
              {gameState.endVote
                ? `Encerrar (${gameState.endVote.votes.length}/${endVoteQuorum})`
                : "Votar p/ Encerrar"}
            </span>
          </button>
          <FeedHistoryButton
            align="left"
            entries={feed.entries}
            className="flex items-center justify-center bg-black/50 hover:bg-black/70 border border-white/10 text-zinc-300 hover:text-white p-1.5 sm:p-2 rounded-lg sm:rounded-xl backdrop-blur-sm transition-all shrink-0"
            iconClassName="w-3 h-3 sm:w-3.5 sm:h-3.5"
          />
          <button
            onClick={() => {
              const next = !soundOn;
              sfx.setEnabled(next);
              setSoundOn(next);
              if (next) sfx.unlock();
            }}
            aria-label={soundOn ? "Desligar som" : "Ligar som"}
            title={soundOn ? "Desligar som" : "Ligar som"}
            className="flex items-center justify-center bg-black/50 hover:bg-black/70 border border-white/10 text-zinc-300 hover:text-white p-1.5 sm:p-2 rounded-lg sm:rounded-xl backdrop-blur-sm transition-all shrink-0">
            {soundOn ? <Volume2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> : <VolumeX className="w-3 h-3 sm:w-3.5 sm:h-3.5" />}
          </button>
        </div>

        {/* ── Leave confirmation modal ── */}
        <AnimatePresence>
          {showLeaveConfirm && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
              <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                className="bg-zinc-900 border border-zinc-700 rounded-2xl p-6 max-w-sm w-full text-center space-y-4 shadow-2xl">
                <h3 className="text-white font-bold text-lg">Voltar ao menu principal?</h3>
                <p className="text-zinc-400 text-sm">Você vai sair da partida em andamento. Os outros jogadores continuam a mesa sem você.</p>
                <div className="flex gap-3">
                  <Button variant="secondary" className="flex-1" onClick={() => setShowLeaveConfirm(false)}>Cancelar</Button>
                  <Button className="flex-1 bg-red-600 hover:bg-red-700 text-white" onClick={handleLeaveConfirmed}>Sair</Button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Disconnect wait overlay ── */}
        <AnimatePresence>
          {showDisconnectOverlay && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
              <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                className="bg-zinc-900 border border-red-500/40 rounded-2xl p-6 max-w-sm w-full text-center space-y-4 shadow-2xl">
                <WifiOff className="w-10 h-10 text-red-400 mx-auto" />
                <h3 className="text-white font-bold text-lg">
                  {missingPlayers.map((p) => p.name).join(", ")} desconectou{missingPlayers.length > 1 ? "ram" : ""}
                </h3>
                <p className="text-zinc-400 text-sm">
                  {disconnectTimer?.paused ? "Contagem pausada" : "Aguardando reconexão..."}
                </p>
                <div className={`text-3xl font-black tabular-nums ${disconnectTimer?.paused ? "text-zinc-500" : "text-red-400"}`}>
                  {String(Math.floor(disconnectMsRemaining / 60000)).padStart(2, "0")}:
                  {String(Math.floor((disconnectMsRemaining % 60000) / 1000)).padStart(2, "0")}
                </div>
                <div className="flex flex-col gap-2">
                  <Button variant="secondary" onClick={toggleDisconnectPause}>
                    {disconnectTimer?.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                    {disconnectTimer?.paused ? "Retomar contagem" : "Pausar contagem"}
                  </Button>
                  <Button variant="secondary" onClick={sendEndVote}
                    disabled={!!me && !!gameState.endVote?.votes.includes(me.id)}>
                    <Flag className="w-4 h-4" />
                    {gameState.endVote
                      ? `Votar p/ encerrar (${gameState.endVote.votes.length}/${endVoteQuorum})`
                      : "Votar para encerrar a partida"}
                  </Button>
                  <Button className="bg-yellow-600 hover:bg-yellow-700 text-white"
                    onClick={() => setDisconnectTimer((prev) => prev ? { ...prev, dismissed: true } : prev)}>
                    Continuar mesmo assim
                  </Button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── TABLE: grid, not absolute positioning: top row with
             opponents and, below it, [left | table | right]. Each thing
             has its own cell, so no player box can cover
             the table (the old ellipse threw the top seat right on top of the
             circle). The table is the only elastic piece: it takes whatever is left of the
             middle cell. pt-7 on mobile: the fixed toolbar (Menu / Votar)
             sits on top of the page's top there. ── */}
        <div ref={mesaRef} className="flex-1 min-h-0 relative flex flex-col pt-7 sm:pt-0">
          {topSeats.length > 0 && (
            <div className="shrink-0 flex justify-center items-end gap-1.5 sm:gap-6 px-1">
              {topSeats.map(renderSeat)}
            </div>
          )}

          <div className="flex-1 min-h-0 flex">
            {sideSeatCount > 0 && (
              <div className="flex-1 min-w-0 flex flex-col-reverse items-center justify-center gap-2">
                {leftSeats.map(renderSeat)}
              </div>
            )}

            {/* Table cell. It is also where to drop a dragged card to
                play (tableDropRef), the whole cell, not just the circle, so the
                target is generous. [container-type:size] gives the circle cqh/cqw
                units that measure THIS cell: it grows up to the cap
                (--table-cap) or until it touches the cell's edge, whichever comes first. */}
            <div ref={tableDropRef}
              className={`${sideSeatCount > 0 ? "flex-[2]" : "flex-1"} min-w-0 relative [container-type:size]`}>
              <div
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center rounded-full border-2 border-dashed border-zinc-700/50 bg-cover bg-center [--table-cap:21rem] sm:[--table-cap:24rem]"
                style={{
                  width: "min(var(--table-cap), calc(100cqh - 1rem), calc(100cqw - 1rem))",
                  aspectRatio: "1",
                  backgroundImage: `linear-gradient(rgba(0,0,0,0.55),rgba(0,0,0,0.55)), url(${TABLE_BG[theme] ?? TABLE_BG.aquarium})`,
                }}>
                {/* No overflow-hidden on purpose: cards played on top of the
                    table must not be clipped by the round shape. */}
                {gameState.tableCards.length === 0 && gameState.phase !== "shuffling" && (
                  <span className="text-zinc-600 font-bold opacity-50 text-sm">MESA VAZIA</span>
                )}

                {gameState.tableCards.map((tc, idx) => {
                  const isWinning = idx === winningTableCardIndex;
                  return (
                    <motion.div
                      key={`table-${roundKey}-${tc.playerId}`}
                      layoutId={`card-${roundKey}-${tc.card.suit}-${tc.card.value}`}
                      initial={{ opacity: 0, scale: 0.3 }}
                      animate={{
                        opacity: 1,
                        scale: (isWinning ? 1.15 : 1) * TABLE_CARD_SCALE,
                        x: (idx - (gameState.tableCards.length - 1) / 2) * (isNarrowScreen ? 22 : 30),
                        rotate: (idx - 1) * 7,
                        zIndex: isWinning ? 5 : idx,
                      }}
                      transition={{ type: "spring", stiffness: 250, damping: 22 }}
                      className="absolute">
                      <PlayingCard card={tc.card} theme={theme} />
                      {isWinning && (
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                          className="absolute -top-6 left-1/2 -translate-x-1/2 text-xs text-yellow-400 font-bold whitespace-nowrap">
                          ⭐ ganhando
                        </motion.div>
                      )}
                    </motion.div>
                  );
                })}
              </div>

              {/* Last trick of the round, still on the table before the scoreboard shows up */}
              {gameState.phase === "round_end" && !scoreboardReady && (
                <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
                  className="absolute top-1 left-1/2 -translate-x-1/2 z-20 text-yellow-300 text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                  Última jogada da rodada
                </motion.div>
              )}

              {/* Public announcement of how the dealer shuffled, at the top of the table
                  cell (it used to sit at the top of the screen, covering the turn arrow
                  of the player on top). */}
              <AnimatePresence>
                {shuffleAnnouncement && (
                  <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
                    className="absolute top-1 left-1/2 -translate-x-1/2 z-40 max-w-full truncate bg-black/60 border border-yellow-500/40 text-yellow-200 text-[10px] sm:text-xs font-bold px-3 py-1.5 rounded-full backdrop-blur-sm whitespace-nowrap">
                    {shuffleAnnouncement.dealerName} embaralhou com {shuffleAnnouncement.label}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Sum of bets x tricks of the round (only while betting) */}
              {gameState.phase === "betting" && (
                <div className="absolute bottom-1 left-1/2 z-20 -translate-x-1/2">
                  <BetMeter
                    sum={gameState.players.reduce((n, p) => n + (p.bet ?? 0), 0)}
                    cards={gameState.currentRoundCards}
                    pending={gameState.players.filter((p) => p.bet === null).length}
                  />
                </div>
              )}

              {/* Shuffle / bet panels: on top of the table (which is
                  empty in these phases), centered in the cell; they no longer push
                  the layout nor steal height from the table. */}
              <div className="absolute inset-0 z-30 flex items-center justify-center p-1 pointer-events-none">
                {gameState.phase === "shuffling" && (
                  <div className="pointer-events-auto max-w-full">
                    <ShufflePanel
                      isDealer={gameState.players[gameState.dealerIndex]?.name === playerName}
                      dealerName={gameState.players[gameState.dealerIndex]?.name ?? ""}
                      onShuffle={(type) => {
                        if (!me) return;
                        const style: ShuffleStyle = type === "lucas" ? "lucas_supreme" : "random";
                        // Makes public to the whole table which method was chosen (informational only).
                        const announcePayload = { dealerName: me.name, label: SHUFFLE_TYPE_LABELS[type] ?? type };
                        setShuffleAnnouncement(announcePayload);
                        setTimeout(() => setShuffleAnnouncement((cur) => (cur?.dealerName === announcePayload.dealerName ? null : cur)), 4000);
                        send({ type: "shuffle_announce", ...announcePayload });
                        // No optimistic prediction here on purpose: shuffling/dealing
                        // involves a draw (shuffleDeck), so the local result would be
                        // different from what the server will actually compute; showing
                        // a "guessed" hand just to swap it again would look like a bug.
                        send({ type: "shuffle", playerId: me.id, style });
                      }}
                    />
                  </div>
                )}

                {me && gameState.phase === "betting" &&
                  gameState.players[gameState.currentPlayerIndex]?.name === playerName && (
                    <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
                      className="pointer-events-auto max-w-full bg-red-950/95 border border-red-500 p-2 sm:p-4 rounded-xl text-center space-y-2 sm:space-y-3 shadow-[0_0_30px_rgba(220,38,38,0.2)]">
                      <h3 className="text-white font-bold text-sm sm:text-lg">Sua vez! Quantas você faz?</h3>
                      {forbiddenBet !== null && forbiddenBet >= 0 && forbiddenBet <= me.cards.length && (
                        <p className="rounded-lg border border-amber-400/50 bg-amber-500/15 px-2.5 py-1.5 text-xs font-bold text-amber-200 sm:text-sm">
                          🚫 Você não pode apostar {forbiddenBet}: a soma fecharia em {gameState.currentRoundCards} e alguém precisa errar
                        </p>
                      )}
                      <div className="flex gap-1.5 sm:gap-2 flex-wrap justify-center">
                        {Array.from({ length: me.cards.length + 1 }).map((_, i) => (
                          <Button key={i} onClick={() => sendBet(i)} variant="secondary" disabled={i === forbiddenBet}
                            className={`w-8 h-8 sm:w-10 sm:h-10 text-sm sm:text-base font-bold disabled:opacity-40 disabled:cursor-not-allowed ${i === forbiddenBet ? "line-through ring-1 ring-red-500/70" : ""}`}>{i}</Button>
                        ))}
                      </div>
                    </motion.div>
                  )}
              </div>
            </div>

            {sideSeatCount > 0 && (
              <div className="flex-1 min-w-0 flex flex-col items-center justify-center gap-2">
                {rightSeats.map(renderSeat)}
              </div>
            )}
          </div>

          {/* Trick flying to the winner: leaves the table center and goes to the
              MEASURED box of whoever won (or mine, at the bottom). z-40, on top of everything. */}
          <AnimatePresence>
            {trickResult?.path && (() => {
              const { from, to } = trickResult.path;
              return (
                <motion.div key="trick-flyout"
                  initial={{ left: from.x, top: from.y, opacity: 1, scale: TABLE_CARD_SCALE }}
                  animate={{ left: from.x, top: from.y, opacity: 1, scale: TABLE_CARD_SCALE }}
                  exit={{ left: to.x, top: to.y, opacity: 0, scale: 0.12 }}
                  transition={{ duration: 0.8, ease: "easeIn" }}
                  className="absolute z-40 pointer-events-none">
                  {trickResult.cards.map((tc, idx) => (
                    <div key={idx} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ transform: `rotate(${idx * 12}deg)` }}>
                      <PlayingCard card={tc.card} theme={theme} />
                    </div>
                  ))}
                </motion.div>
              );
            })()}
          </AnimatePresence>
        </div>

        {/* ── MY AREA ── Phone/tablet: [vira + tricks + me] on one row and the hand
             below. Wide screen (xl): everything on a single row, [vira + tricks | hand |
             me]; leaves much more height for the table, which was what was missing on
             laptops (e.g. 1536x730). `xl:contents` makes the children of the row
             above become direct grid items. */}
        {me && (
          // pb-4/pb-5: the cards at the fan's tips rotate around a pivot
          // BELOW the hand, so their bottom corners drop ~10-15px past
          // the hand line; without this slack the board's overflow-hidden clipped them.
          <div className="shrink-0 flex flex-col items-center gap-1 sm:gap-2 pb-4 sm:pb-5 xl:grid xl:grid-cols-[1fr_auto_1fr] xl:items-end xl:gap-6">
            <div className="flex items-end gap-1 sm:gap-4 justify-center px-1 sm:px-4 xl:contents">
              {/* Left cell (wide screen): history on the left, vira + tricks on the right. The history
                  takes whatever is left beside the tricks (shrinks when they grow and disappears if it gets too
                  narrow, see .fodinha-feed), so it never sits on top of anything. */}
              <div className="flex items-end gap-1 sm:gap-4 xl:col-start-1 xl:row-start-1 xl:w-full xl:min-w-0 xl:justify-between">
                <div className="fodinha-feed relative hidden h-0 min-w-0 max-w-[16rem] flex-1 self-end xl:block">
                  <div className="fodinha-feed-inner absolute inset-x-0 bottom-0">
                    <FeedList entries={feed.entries} visible={5} />
                  </div>
                </div>
              <div className="flex shrink-0 items-end gap-1 sm:gap-4">
                {/* Vira. `scale-[]` alone does not reduce the space reserved in the
                    layout (only the paint), so the wrapper fixes the already
                    reduced size. */}
                {gameState.vira && (
                  <div className="flex flex-col items-center gap-0.5 shrink-0">
                    <span className="text-zinc-400 font-bold uppercase tracking-widest text-[9px] whitespace-nowrap">Vira</span>
                    <div className="w-[2.38rem] h-[3.17rem] sm:w-[4.32rem] sm:h-[6.05rem] overflow-hidden">
                      <div className="scale-[0.55] sm:scale-[0.6] origin-top-left">
                        <PlayingCard card={gameState.vira} theme={theme} />
                      </div>
                    </div>
                  </div>
                )}

                {/* Won-cards pile: wrapper with the ALREADY reduced size, for the
                    same reason as the vira above. */}
                <div className="flex gap-0.5 sm:gap-1 items-end min-w-[36px] sm:min-w-[60px]">
                  <AnimatePresence>
                    {me.wonCards && me.wonCards.map((trick, trickIdx) => (
                      <div key={trickIdx} className="w-[0.7rem] h-[0.96rem] sm:w-12 sm:h-[4.5rem] overflow-hidden">
                        <motion.div initial={{ scale: 0, y: 20 }}
                          animate={{ scale: isNarrowScreen ? 0.35 : 0.5, y: 0 }}
                          exit={{ scale: 0 }} className="relative w-8 h-11 sm:w-24 sm:h-36 origin-bottom-left">
                          {trick.map((c, cIdx) => (
                            <div key={cIdx} className="absolute bottom-0 left-0"
                              style={{ transform: `rotate(${(cIdx - trick.length / 2) * 6}deg)`, zIndex: cIdx }}>
                              <PlayingCard card={c} theme={theme} />
                            </div>
                          ))}
                        </motion.div>
                      </div>
                    ))}
                  </AnimatePresence>
                </div>
              </div>
              </div>

              {/* My avatar */}
              <div className="flex flex-col items-center gap-1 shrink-0 xl:col-start-3 xl:row-start-1 xl:justify-self-start">
                {isMeActive && <ActiveArrow direction="down" />}
                <div ref={myBoxRef} className={`bg-zinc-900 p-1.5 sm:p-3 rounded-t-lg sm:rounded-t-xl xl:rounded-xl border-t border-l border-r xl:border-b w-fit min-w-24 sm:min-w-44 max-w-[55vw] sm:max-w-none text-center relative z-20 transition-all ${
                  isMeActive ? "border-yellow-400 shadow-yellow-400/20 shadow-lg" : "border-zinc-800"
                }`}>
                  {/* Emoji picker */}
                  <div className="absolute -top-3 -right-3 sm:-top-4 sm:-right-4">
                    <Popover>
                      <PopoverTrigger className="rounded-full w-7 h-7 sm:w-9 sm:h-9 bg-zinc-800 border border-zinc-700 hover:bg-zinc-700 text-white shadow-lg flex items-center justify-center">
                        <SmilePlus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-2 bg-zinc-900 border-zinc-800 flex gap-2" side="top">
                        {["😂", "🤡", "😡", "💀", "🍻", "🔥"].map((emoji) => (
                          <button key={emoji}
                            onClick={() => sendEmoji(emoji)}
                            className="text-2xl hover:scale-125 transition-transform">
                            {emoji}
                          </button>
                        ))}
                      </PopoverContent>
                    </Popover>
                  </div>

                  <div className="flex items-center justify-center gap-1 sm:gap-1.5">
                    <PlayerAvatar avatarUrl={me.avatarUrl} name={me.name} className="w-5 h-5 sm:w-8 sm:h-8 text-[10px] sm:text-sm" />
                    <div className="text-[11px] sm:text-base font-bold text-white whitespace-nowrap">
                      {me.name}
                    </div>
                  </div>
                  {isMeActive && activeActionLabel && (
                    <div className="flex justify-center"><ActiveBadge label={activeActionLabel} /></div>
                  )}
                  <div className="text-red-400 font-bold text-[10px] sm:text-sm"><ScoreDelta value={me.score}>{(shown) => <>💀 {shown}</>}</ScoreDelta> pts</div>
                  <div className="text-zinc-400 text-[10px] sm:text-xs">Vazas: {me.tricks} / {me.bet !== null ? me.bet : "?"}</div>
                </div>
              </div>
            </div>

            {/* My hand: drag a card to reorganize, or drop it
                on the table to play. A simple tap (without dragging) plays
                nothing, on purpose: you can reorganize without playing by accident. */}
            <div ref={handRowRef} className="flex items-end justify-center w-full px-1 sm:px-4 relative z-30 xl:col-start-2 xl:row-start-1 xl:w-auto">
              {orderedHandCards.map(({ key, card, originalIndex }, i) => (
                <HandCard
                  key={key}
                  cardKey={key}
                  card={card}
                  hidden={isBlindRound}
                  theme={theme}
                  backIndex={i}
                  isMyTurn={isMyTurn}
                  canDrag={gameState.phase === "playing" || gameState.phase === "betting"}
                  marginLeftRem={i === 0 ? 0 : handOverlapRem}
                  fanAngle={(i - (orderedHandCards.length - 1) / 2) * handFanStepDeg}
                  layoutId={`card-${roundKey}-${card.suit}-${card.value}`}
                  onRegisterRef={registerHandCardRef}
                  onPlay={() => sendPlayCard(originalIndex)}
                  onReorder={handleHandReorder}
                  tableDropRef={tableDropRef}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </LayoutGroup>
  );
}
