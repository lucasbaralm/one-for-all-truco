"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { fodinhaRoomStatus } from "@/lib/services";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Users, Crown, Loader2, Play, GripVertical } from "lucide-react";
import { Reorder } from "framer-motion";
import GameBoard from "./GameBoard";
import { PlayerAvatar } from "./PlayerAvatar";

export type PlayerPresence = {
  id: string;
  name: string;
  joinedAt: string;
  avatarUrl?: string | null;
};

// Display-only names for the 3 Test Mode bots; the real id (which the
// room server uses to know who to control on its own) is always "bot:N".
const BOT_NAMES = ["Robô 1", "Robô 2", "Robô 3"];

export default function RoomManager({ roomId, testMode = false }: { roomId: string; testMode?: boolean }) {
  const router = useRouter();
  const [playerName, setPlayerName] = useState("");
  const [players, setPlayers] = useState<PlayerPresence[]>([]);
  const [isHost, setIsHost] = useState(false);
  const [status, setStatus] = useState<"connecting" | "waiting" | "playing">("connecting");
  const [roomChannel, setRoomChannel] = useState<any>(null);
  // Seat order the players chose by dragging in the waiting room
  // (null = nobody touched it yet, use the natural arrival order). It is display/seat
  // only, purely local + broadcast, not a game rule and it does not
  // decide who the host is (that keeps coming only from presence).
  const [seatOrder, setSeatOrder] = useState<string[] | null>(null);

  useEffect(() => {
    let channel: any;
    // In dev, React StrictMode (and Fast Refresh) mounts/unmounts the effect
    // again very quickly; since setupRoom is async and only creates the channel after an
    // `await`, the cleanup of the FIRST mount can run before the channel even
    // exists (the `if (channel)` in the cleanup catches nothing), leaving an
    // orphan, subscribed channel, which breaks `.on()` on any new attempt at it.
    // This guard ensures that, if the effect was already cleaned up, the discarded mount
    // never gets to create/subscribe a real channel.
    let cancelled = false;

    const setupRoom = async () => {
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (!data.session) {
        router.push("/");
        return;
      }
      const name = data.session.user.user_metadata.username || "Jogador";
      // avatar_url only exists in each user's own user_metadata, which is
      // why it needs to travel via presence/initialPlayers to the other
      // players, and cannot be fetched straight from Supabase for another user.
      const avatarUrl: string | null = data.session.user.user_metadata.avatar_url ?? null;
      setPlayerName(name);

      // Test Mode: me vs 3 bots, no presence and no real other players;
      // jumps straight into the game with a synthetic player list
      // (the room server recognizes the "bot:" prefix and plays for them on its own).
      if (testMode) {
        const now = new Date().toISOString();
        setPlayers([
          { id: name, name, joinedAt: now, avatarUrl },
          ...BOT_NAMES.map((botName, i) => ({ id: `bot:${i + 1}`, name: botName, joinedAt: now, avatarUrl: null })),
        ]);
        setStatus("playing");
        return;
      }

      // Conectar ao Supabase Realtime via Channel
      channel = supabase.channel(`room:${roomId}`, {
        config: {
          presence: {
            key: name,
          },
        },
      });
      setRoomChannel(channel);

      channel
        .on("presence", { event: "sync" }, () => {
          const state = channel.presenceState();
          const connectedPlayers: PlayerPresence[] = [];

          for (const [key, presencesValue] of Object.entries(state)) {
            const presences = presencesValue as any[];
            const p = presences[0] as { name: string; joinedAt: string; avatarUrl?: string | null };
            connectedPlayers.push({
              id: key,
              name: p.name,
              joinedAt: p.joinedAt,
              avatarUrl: p.avatarUrl ?? null,
            });
          }

          connectedPlayers.sort((a, b) => new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime());
          // Presence "sync" fires all the time (any reconnection of ANY
          // player on the channel, keep-alives, etc.), always with NEW objects,
          // even when nothing actually changed. Without this guard, the list (and the
          // objects of each player) changed reference on every sync, which
          // confused Reorder.Item (which tracks identity by
          // reference) in the middle of a drag, making the item "reset".
          setPlayers((prev) => {
            const changed =
              prev.length !== connectedPlayers.length ||
              connectedPlayers.some((cp, i) => prev[i]?.id !== cp.id || prev[i]?.joinedAt !== cp.joinedAt || prev[i]?.avatarUrl !== cp.avatarUrl);
            return changed ? connectedPlayers : prev;
          });

          if (connectedPlayers.length > 0 && connectedPlayers[0].name === name) {
            setIsHost(true);
          } else {
            setIsHost(false);
          }

          // Presence re-syncs whenever ANY player joins/leaves/reconnects
          // (Supabase Presence's "sync" event fires for everyone on the channel).
          // If the game is already in progress, another person's reconnection must not
          // throw us back to the lobby; it only enters "waiting" before "playing".
          setStatus((prev) => (prev === "playing" ? prev : "waiting"));
        })
        // ← CRITICAL: guests listen for the host's start signal
        .on("broadcast", { event: "start_game" }, () => {
          setStatus("playing");
        })
        // Also transition if a sync_state arrives while still in lobby
        // (handles: guest refreshes page after game already started)
        .on("broadcast", { event: "sync_state" }, () => {
          setStatus((prev) => prev === "waiting" ? "playing" : prev);
        })
        // Someone dragged to swap seats in the waiting room; everybody
        // adopts the same order, so the match starts with the seating
        // that was agreed on, not the raw arrival order.
        .on("broadcast", { event: "seat_reorder" }, (res: any) => {
          if (Array.isArray(res.payload?.order)) setSeatOrder(res.payload.order);
        })
        .subscribe(async (status: string) => {
          if (cancelled) return;
          if (status === "SUBSCRIBED") {
            // joinedAt must be stable across reconnections (refresh, wifi dropping),
            // otherwise every reconnection "resets" the player's position to the end of the
            // presence queue, which scrambles the turn order and switches the host for no reason.
            // We store it in the browser's localStorage, per room+name, and reuse it.
            const storageKey = `fodinha:joinedAt:${roomId}:${name}`;
            let joinedAt = window.localStorage.getItem(storageKey);
            if (!joinedAt) {
              joinedAt = new Date().toISOString();
              window.localStorage.setItem(storageKey, joinedAt);
            }

            await channel.track({
              name: name,
              joinedAt,
              avatarUrl,
            });
            if (cancelled) return;

            // Check if a game is already in progress (late joiner / page refresh). The room server answers
            // (party/server.ts onRequest): the Supabase `rooms` table is no longer readable with the public key.
            const room = await fodinhaRoomStatus(roomId);
            if (cancelled) return;
            if (room?.exists) {
              setStatus("playing");
            }
          }
        });
    };

    setupRoom();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [roomId, router, testMode]);

  // Reconciles the agreed order (seatOrder) with who is actually present:
  // keeps the chosen order for whoever is still in the room, drops whoever left, and
  // puts new people (not yet dragged by anyone) at the end.
  const orderedPlayers = seatOrder
    ? [
        ...seatOrder.filter((id) => players.some((p) => p.id === id)).map((id) => players.find((p) => p.id === id)!),
        ...players.filter((p) => !seatOrder.includes(p.id)),
      ]
    : players;

  // "Real" host for authority purposes (whoever arrived first and is still
  // connected), independent of seat, which is just cosmetics/turn order.
  const trueHostName = players[0]?.name;

  // Someone dragged a seat: adopt it locally and tell the whole table, so
  // everyone starts the match with the same agreed order.
  const handleSeatReorder = (newOrder: PlayerPresence[]) => {
    const order = newOrder.map((p) => p.id);
    setSeatOrder(order);
    roomChannel?.send({ type: "broadcast", event: "seat_reorder", payload: { order } });
  };

  // If someone new joins after an agreed order already existed, resend
  // it to the table (the newcomer had not received any earlier reorder
  // broadcast; without this they would only see the raw arrival order).
  useEffect(() => {
    if (seatOrder && roomChannel) {
      roomChannel.send({ type: "broadcast", event: "seat_reorder", payload: { order: seatOrder } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [players.length]);

  const handleStartGame = () => {
    // Only the Host can start
    if (!isHost || !roomChannel) return;

    // Send a BROADCAST message for everyone to start the game
    roomChannel.send({
      type: "broadcast",
      event: "start_game",
      payload: { timestamp: new Date().toISOString() },
    });

    // Switch the screen to "playing"
    setStatus("playing");
  };

  if (status === "connecting") {
    return (
      <div className="flex flex-col items-center justify-center space-y-4 flex-1 text-zinc-400">
        <Loader2 className="w-10 h-10 animate-spin text-red-500" />
        <p>Conectando à sala {roomId}...</p>
      </div>
    );
  }

  if (status === "playing") {
    return (
      <GameBoard
        roomId={roomId}
        playerName={playerName}
        initialPlayers={orderedPlayers}
      />
    );
  }

  return (
    <div className="w-full max-w-2xl mx-auto space-y-6 pt-10">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-black text-white">Sala: {roomId}</h2>
          <p className="text-zinc-400">Aguardando jogadores...</p>
        </div>
        <div className="flex items-center gap-2 bg-zinc-900 px-4 py-2 rounded-full border border-zinc-800">
          <Users className="w-5 h-5 text-zinc-400" />
          <span className="text-white font-bold">{players.length}</span>
        </div>
      </div>

      <Card className="bg-zinc-900 border-zinc-800">
        <CardHeader>
          <CardTitle className="text-white">Jogadores na Mesa</CardTitle>
          <p className="text-zinc-500 text-sm">Arraste pra trocar a ordem dos assentos antes de começar.</p>
        </CardHeader>
        <CardContent>
          <Reorder.Group as="div" axis="y" values={orderedPlayers} onReorder={handleSeatReorder} className="space-y-3">
            {orderedPlayers.map((p) => (
              <Reorder.Item
                as="div"
                key={p.id}
                value={p}
                whileDrag={{ scale: 1.03, boxShadow: "0 12px 28px rgba(0,0,0,0.45)", zIndex: 10 }}
                className="flex items-center justify-between bg-zinc-950 p-4 rounded-xl border border-zinc-800/50 cursor-grab active:cursor-grabbing"
              >
                <div className="flex items-center gap-3">
                  <GripVertical className="w-4 h-4 text-zinc-600 shrink-0" />
                  <PlayerAvatar avatarUrl={p.avatarUrl} name={p.name} />
                  <span className="text-white font-medium text-lg">{p.name} {p.name === playerName ? "(Você)" : ""}</span>
                </div>
                {p.name === trueHostName && (
                  <div className="flex items-center gap-1 text-yellow-500 bg-yellow-500/10 px-3 py-1 rounded-full text-sm font-bold shrink-0">
                    <Crown className="w-4 h-4" /> Host
                  </div>
                )}
              </Reorder.Item>
            ))}
          </Reorder.Group>
        </CardContent>
      </Card>

      {isHost ? (
        <Button 
          onClick={handleStartGame}
          disabled={players.length < 2}
          className="w-full h-14 bg-red-600 hover:bg-red-700 text-white font-bold text-xl rounded-xl"
        >
          {players.length < 2 ? "Aguardando mais jogadores..." : (
            <span className="flex items-center gap-2"><Play className="w-5 h-5 fill-current" /> Iniciar Partida</span>
          )}
        </Button>
      ) : (
        <div className="text-center p-6 bg-zinc-900 rounded-xl border border-zinc-800">
          <Loader2 className="w-6 h-6 animate-spin text-red-500 mx-auto mb-2" />
          <p className="text-zinc-400">Aguardando o host iniciar a partida...</p>
        </div>
      )}
    </div>
  );
}
