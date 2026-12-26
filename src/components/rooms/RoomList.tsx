"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Bot, Crown, Eye, Radio } from "lucide-react";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";
import { GAMES, roomPath } from "@/lib/games";
import { type RoomAction, type RoomEntry, isFull, roomAction, roomKey, roomsSummary, sinceLabel, sortRooms } from "@/lib/rooms";
import { fetchRooms } from "@/lib/services";
import { supabase } from "@/lib/supabase/client";

// "Salas agora": every room with people in it, on the games menu. Open lobbies take you to a seat; full ones and matches
// that already started let you watch (and take a seat when one frees up in the lobby). The room servers tell the
// directory what they look like (party/room-link.ts); this only asks for the list every few seconds.

const REFRESH_MS = 4000;
/** After this many failures in a row the list disappears (the banner of the services says what is wrong). */
const MAX_FAILURES = 3;
const MAX_AVATARS = 5;
/** Rooms on screen before "Ver todas": the games below must stay within reach. */
const SHORT_LIST = 6;
const SHORT_LIST_PHONE = 3;

interface Live {
  rooms: RoomEntry[];
  me: string | null;
  now: number;
}

function useLiveRooms(): Live | null {
  const [live, setLive] = useState<Live | null>(null);

  useEffect(() => {
    let alive = true;
    let failures = 0;
    let busy = false;
    const refresh = async () => {
      // A hidden tab doesn't need the list; it refreshes as soon as it is back in front.
      if (busy || document.hidden) return;
      busy = true;
      const session = await supabase.auth.getSession().then(({ data }) => data.session, () => null);
      const rooms = session ? await fetchRooms(session.access_token) : null;
      busy = false;
      if (!alive) return;
      if (rooms) {
        failures = 0;
        setLive({ rooms, me: session?.user.user_metadata.username ?? null, now: Date.now() });
      } else if (++failures >= MAX_FAILURES) setLive(null);
    };
    void refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  return live;
}

const ACTION: Record<RoomAction, { label: string; className: string }> = {
  back: { label: "Voltar", className: "bg-yellow-400 text-black" },
  join: { label: "Entrar", className: "bg-emerald-500 text-emerald-950" },
  watch: { label: "Assistir", className: "bg-white/10 text-zinc-200" },
};

function statusOf(room: RoomEntry): { label: string; className: string } {
  if (room.phase === "playing") return { label: "Em jogo", className: "bg-red-500/20 text-red-300" };
  if (room.phase === "over") return { label: "Fim de jogo", className: "bg-zinc-500/25 text-zinc-300" };
  if (isFull(room)) return { label: "Cheia", className: "bg-amber-500/20 text-amber-200" };
  return { label: "Aberta", className: "bg-emerald-500/20 text-emerald-300" };
}

function RoomCard({ room, me, now }: { room: RoomEntry; me: string | null; now: number }) {
  const game = GAMES[room.game];
  const action = roomAction(room, me);
  const status = statusOf(room);
  const extra = room.players.length - MAX_AVATARS;
  return (
    <Link
      href={roomPath(room.game, room.room)}
      data-room={roomKey(room)}
      data-room-phase={room.phase}
      data-room-action={action}
      className="group flex h-full min-w-0 flex-col gap-2 rounded-2xl border border-white/10 bg-zinc-900/90 p-3 shadow-xl transition-colors hover:border-white/30"
      style={{ borderLeft: `4px solid ${game.accent}` }}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-black text-white">
          <span aria-hidden>{game.emoji}</span> {game.label}
        </span>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[0.65rem] font-black uppercase tracking-wide ${status.className}`}>{status.label}</span>
      </div>

      <div className="flex min-w-0 items-center gap-2 text-xs text-zinc-400">
        <span className="shrink-0 font-mono text-sm font-bold tracking-widest text-zinc-200">{room.room}</span>
        {room.host && (
          <span className="flex min-w-0 items-center gap-1">
            <Crown className="h-3 w-3 shrink-0 text-yellow-400" /> <span className="truncate">{room.host}</span>
          </span>
        )}
        <span className="ml-auto shrink-0">{sinceLabel(room.since, now)}</span>
      </div>

      <div className="mt-auto flex items-center gap-2">
        <div className="flex items-center" title={room.players.map((p) => p.name).join(", ")}>
          {room.players.slice(0, MAX_AVATARS).map((p, i) => (
            <span key={`${p.name}-${i}`} className={`rounded-full ring-2 ring-zinc-900 ${i > 0 ? "-ml-1.5" : ""} ${p.connected ? "" : "opacity-40"}`}>
              {p.bot ? (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-emerald-950">
                  <Bot className="h-3.5 w-3.5" />
                </span>
              ) : (
                <PlayerAvatar avatarUrl={p.avatarUrl} name={p.name} className="h-6 w-6 text-[0.65rem]" />
              )}
            </span>
          ))}
          {extra > 0 && <span className="ml-1 text-xs font-bold text-zinc-400">+{extra}</span>}
        </div>
        <span className="text-xs font-semibold text-zinc-300">
          {room.players.length}
          {game.max !== null && `/${game.max}`}
        </span>
        {room.watchers > 0 && (
          <span className="flex items-center gap-0.5 text-xs text-zinc-400" title="Assistindo">
            <Eye className="h-3 w-3" /> {room.watchers}
          </span>
        )}
        <span className={`ml-auto flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-black ${ACTION[action].className}`}>
          {ACTION[action].label} <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}

export function RoomList() {
  const live = useLiveRooms();
  const [showAll, setShowAll] = useState(false);
  if (!live) return null;
  const rooms = sortRooms(live.rooms, live.me);
  const shown = showAll ? rooms : rooms.slice(0, SHORT_LIST);

  return (
    <section className="space-y-3" aria-label="Salas agora" data-room-list={rooms.length}>
      <div className="flex items-baseline gap-2">
        <h2 className="flex items-center gap-2 text-lg font-black text-white">
          <Radio className={`h-4 w-4 self-center ${rooms.length > 0 ? "text-emerald-400" : "text-zinc-500"}`} /> Salas agora
        </h2>
        <p className="text-xs font-semibold text-zinc-400">
          {rooms.length === 0 ? "Nenhuma sala no momento. Escolha um jogo e crie a primeira!" : roomsSummary(rooms)}
        </p>
      </div>
      {rooms.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence initial={false} mode="popLayout">
            {shown.map((room, i) => (
              <motion.div key={roomKey(room)} layout initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: 0.2 }} className={`min-w-0 ${!showAll && i >= SHORT_LIST_PHONE ? "max-sm:hidden" : ""}`}>
                <RoomCard room={room} me={live.me} now={live.now} />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
      {rooms.length > SHORT_LIST_PHONE && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          data-room-list-toggle=""
          className={`w-full rounded-xl border border-white/10 bg-black/40 py-2 text-sm font-bold text-zinc-300 hover:bg-white/10 ${rooms.length <= SHORT_LIST ? "sm:hidden" : ""}`}
        >
          {showAll ? "Mostrar menos" : `Ver todas as salas (${rooms.length})`}
        </button>
      )}
    </section>
  );
}
