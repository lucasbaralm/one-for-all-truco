import type { Conn, ConnContext, RoomHandler, RoomPort } from "./room-types";
import {
  GameState,
  PlayerState,
  createInitialState,
  startNextRound,
  handleBet,
  handlePlayCard,
  handleShuffleAndDeal,
  voteToEndMatch,
} from "../src/lib/game/state-machine";
import { getWinningCardIndex } from "../src/lib/game/rules";
import { ClientMessage } from "../src/lib/game/party-protocol";
import { fodinhaView } from "../src/lib/game/view";
import { type AdminEnv, serverWriteHeaders } from "./supabaseAdmin";
import { type WakeEnv, wakeSupabase } from "./supabaseWake";

const STATE_KEY = "state";

// Same values used today on the client (GameBoard.tsx), kept here to
// preserve the same pace/UX of trick and scoreboard reveal, only running
// on the (neutral) server side instead of in the browser of whoever is "host".
const TRICK_REVEAL_MS = 1200;
const TRICK_SELF_WIN_REVEAL_MS = 2000;
const LAST_TRICK_REVEAL_MS = 3000;
const SCOREBOARD_MS = 3000;

// Prefix that identifies a player controlled by the server (Test Mode,
// "me vs 3 AIs"). It is not a real player, so it will never have its own
// WebSocket connection; the server decides and "plays" for it automatically.
const BOT_ID_PREFIX = "bot:";
// Delay before a bot acts, just so it doesn't look instant/robotic.
const BOT_MIN_DELAY_MS = 500;
const BOT_MAX_DELAY_MS = 1200;

type Env = WakeEnv & AdminEnv;

export default class FodinhaRoom implements RoomHandler {
  state: GameState | null = null;

  constructor(readonly room: RoomPort) {}

  private get env(): Env {
    return this.room.env as unknown as Env;
  }

  // Loads the game this room already had (it survives restarts/eviction of the room server). It lives in the
  // room's own storage: it used to be the Supabase `rooms` table, readable and writable with the public key,
  // which exposed every hand and let anyone overwrite a game.
  async onStart() {
    this.state = (await this.room.storage.get<GameState>(STATE_KEY)) ?? null;
  }

  // GET /parties/main/<room>: does this room already have a game? The lobby asks before creating a room (so
  // a new code doesn't land on someone else's game) and the room screen asks to skip the waiting room when
  // a game is already on. Says nothing else about the game.
  async onRequest(request: Request) {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS" };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers: cors });
    const body = { exists: this.state !== null, phase: this.state?.phase ?? null };
    return new Response(JSON.stringify(body), { headers: { ...cors, "content-type": "application/json", "cache-control": "no-store" } });
  }

  // Verifies the Supabase access token against Supabase's own auth API
  // (avoids having to store the JWT secret here) and confirms that the
  // claimed playerId matches the actually authenticated user.
  async onConnect(connection: Conn, ctx: ConnContext) {
    const url = new URL(ctx.request.url);
    const token = url.searchParams.get("token");
    const claimedName = url.searchParams.get("playerId");
    const { SUPABASE_URL, SUPABASE_ANON_KEY } = this.env;

    if (!token || !claimedName) {
      connection.close(4001, "missing auth");
      return;
    }

    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY },
      });
      if (!res.ok) {
        // 5xx: Supabase itself is failing (maybe a paused project): ask for a restore (no-op without the token).
        if (res.status >= 500) void wakeSupabase(this.env).catch(() => {});
        connection.close(4001, "unauthorized");
        return;
      }
      const user = (await res.json()) as { user_metadata?: { username?: string } };
      const verifiedName = user.user_metadata?.username;
      if (!verifiedName || verifiedName !== claimedName) {
        connection.close(4001, "identity mismatch");
        return;
      }
      connection.setState({ username: verifiedName });
    } catch {
      // Supabase unreachable (maybe a paused project): ask for a restore (no-op without the token).
      void wakeSupabase(this.env).catch(() => {});
      connection.close(4001, "auth check failed");
      return;
    }

    if (this.state) this.sendState(connection, this.state);
  }

  /** Each connection gets ITS view: the other hands never leave the server (src/lib/game/view.ts). */
  private sendState(connection: Conn, state: GameState) {
    connection.send(JSON.stringify({ type: "state", state: fodinhaView(state, this.verifiedName(connection)) }));
  }

  private verifiedName(sender: Conn): string | null {
    const s = sender.state as { username?: string } | null;
    return s?.username ?? null;
  }

  // Saved in the room's own storage (see onStart).
  private async persist(state: GameState) {
    try {
      await this.room.storage.put(STATE_KEY, state);
    } catch {
      // best-effort: the next write fixes it, and the in-memory state of the
      // room server remains the source of truth for the connected clients
    }
  }

  private broadcastState() {
    const state = this.state;
    if (!state) return;
    for (const c of this.room.getConnections()) this.sendState(c, state);
  }

  private async persistMatchHistoryIfGameOver(prevPhase: string, next: GameState) {
    if (next.phase !== "game_over" || prevPhase === "game_over") return;
    const sorted = [...next.players].sort((a, b) => a.score - b.score);
    try {
      await fetch(`${this.env.SUPABASE_URL}/rest/v1/match_history`, {
        method: "POST",
        // The server-only key: the public key can't insert into match_history (party/supabaseAdmin.ts).
        headers: { ...serverWriteHeaders(this.env), "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({
          room_id: this.room.id,
          winner_name: sorted[0].name,
          players_summary: sorted.map((p) => ({ name: p.name, score: p.score })),
        }),
      });
    } catch {
      // history is best-effort, it must not block the game itself
    }
  }

  // Applies a state transition in full: persists, saves the history
  // if the game ended, and broadcasts to everyone. Used by every action
  // that doesn't need to hold a trick reveal first (see play_card).
  private async applyAndBroadcast(prevPhase: string, next: GameState) {
    this.state = next;
    await Promise.all([this.persist(next), this.persistMatchHistoryIfGameOver(prevPhase, next)]);
    this.broadcastState();
  }

  // After the reveal hold (trick or scoreboard), advances to the next round
  // only if it still makes sense (nobody else called this earlier by mistake).
  private scheduleAdvance(delayMs: number) {
    setTimeout(async () => {
      if (!this.state || this.state.phase !== "round_end") return;
      await this.applyAndBroadcast(this.state.phase, startNextRound(this.state));
      this.scheduleBotTurnIfNeeded();
    }, delayMs);
  }

  // ── Test Mode: "bot:*" players are controlled by the server itself,
  // with no WebSocket connection at all, and choose everything randomly. ──
  private isBot(playerId: string): boolean {
    return playerId.startsWith(BOT_ID_PREFIX);
  }

  private randomBotAction(state: GameState, botId: string): ClientMessage | null {
    const bot = state.players.find((p) => p.id === botId);
    if (!bot) return null;

    if (state.phase === "shuffling") {
      return { type: "shuffle", playerId: botId, style: "random" };
    }

    if (state.phase === "betting") {
      // Same rule as the "closing" the UI uses: only this bot is left to bet,
      // and a specific value would make the sum = the round's cards.
      const isClosingBet = state.players.filter((p) => p.bet === null).length === 1;
      const forbidden = isClosingBet
        ? state.currentRoundCards - state.players.reduce((sum, p) => sum + (p.bet ?? 0), 0)
        : null;
      const options: number[] = [];
      for (let i = 0; i <= bot.cards.length; i++) {
        if (i !== forbidden) options.push(i);
      }
      const bet = options[Math.floor(Math.random() * options.length)];
      return { type: "bet", playerId: botId, bet };
    }

    if (state.phase === "playing" && bot.cards.length > 0) {
      const cardIndex = Math.floor(Math.random() * bot.cards.length);
      return { type: "play_card", playerId: botId, cardIndex };
    }

    return null;
  }

  // Called after every state change: if whoever has the turn now is a
  // bot, schedules its move automatically after a small delay.
  private scheduleBotTurnIfNeeded() {
    const state = this.state;
    if (!state) return;
    if (state.phase !== "shuffling" && state.phase !== "betting" && state.phase !== "playing") return;
    const actorId = state.players[state.currentPlayerIndex]?.id;
    if (!actorId || !this.isBot(actorId)) return;

    const delay = BOT_MIN_DELAY_MS + Math.random() * (BOT_MAX_DELAY_MS - BOT_MIN_DELAY_MS);
    setTimeout(() => {
      // Rechecks: the state may have changed in the meantime (e.g. someone
      // voted to end the game) and it may no longer be this bot's turn.
      const cur = this.state;
      if (!cur) return;
      if (cur.phase !== "shuffling" && cur.phase !== "betting" && cur.phase !== "playing") return;
      if (cur.players[cur.currentPlayerIndex]?.id !== actorId) return;

      const action = this.randomBotAction(cur, actorId);
      if (action) void this.applyClientMessage(action);
    }, delay);
  }

  // Core of every action that changes the game. Used both by real messages
  // (via onMessage, already with the verified identity) and by the automatic
  // moves of the Test Mode bots (which never go through onMessage,
  // since they have no WebSocket connection to verify).
  private async applyClientMessage(message: ClientMessage) {
    if (message.type === "start_game") {
      // Allows creating from scratch (no game yet) or restarting after
      // a game_over, but never stepping on a game in progress.
      if (this.state && this.state.phase !== "game_over") return;
      await this.applyAndBroadcast(
        this.state?.phase ?? "waiting",
        startNextRound(createInitialState(message.players))
      );
      this.scheduleBotTurnIfNeeded();
      return;
    }

    if (!this.state) return;

    if (message.type === "bet") {
      await this.applyAndBroadcast(this.state.phase, handleBet(this.state, message.playerId, message.bet));
      this.scheduleBotTurnIfNeeded();
      return;
    }

    if (message.type === "shuffle") {
      await this.applyAndBroadcast(
        this.state.phase,
        handleShuffleAndDeal(this.state, message.playerId, message.style)
      );
      this.scheduleBotTurnIfNeeded();
      return;
    }

    if (message.type === "vote_end") {
      const connectedCount = [...this.room.getConnections()].length;
      await this.applyAndBroadcast(
        this.state.phase,
        voteToEndMatch(this.state, message.playerId, connectedCount)
      );
      return;
    }

    if (message.type === "play_card") {
      const prev = this.state;
      if (prev.phase !== "playing") return;
      const currentPlayer = prev.players[prev.currentPlayerIndex];
      if (currentPlayer.id !== message.playerId) return;

      const next = handlePlayCard(prev, message.playerId, message.cardIndex);
      const trickJustEnded =
        prev.tableCards.length === prev.players.length - 1 && next.tableCards.length === 0;

      if (trickJustEnded && prev.vira) {
        const lastCard = prev.players.find((p: PlayerState) => p.id === message.playerId)?.cards[
          message.cardIndex
        ];
        if (lastCard) {
          const completedCards = [...prev.tableCards, { playerId: message.playerId, card: lastCard }];
          const winIdx = getWinningCardIndex(completedCards.map((tc) => tc.card), prev.vira);
          const winnerId = completedCards[winIdx]?.playerId;
          if (winnerId) {
            // Holds the trick visible for everyone before applying the
            // real turn advance: nobody (not even who played) sees the
            // state advance until the hold ends, so there is no way to
            // "play again by accident" during the reveal.
            const holdMs = winnerId === message.playerId ? TRICK_SELF_WIN_REVEAL_MS : TRICK_REVEAL_MS;
            this.room.broadcast(JSON.stringify({ type: "trick_result", winnerId, cards: completedCards }));
            setTimeout(async () => {
              await this.applyAndBroadcast(prev.phase, next);
              // round_end never happens together with trickJustEnded (the last
              // trick of the round stays visible on the table, tableCards isn't cleared),
              // but if that ever changes, the guard below remains correct.
              if (next.phase === "round_end") this.scheduleAdvance(LAST_TRICK_REVEAL_MS + SCOREBOARD_MS);
              else this.scheduleBotTurnIfNeeded();
            }, holdMs);
            return;
          }
        }
      }

      await this.applyAndBroadcast(prev.phase, next);
      if (next.phase === "round_end") this.scheduleAdvance(LAST_TRICK_REVEAL_MS + SCOREBOARD_MS);
      else this.scheduleBotTurnIfNeeded();
    }
  }

  async onMessage(raw: string | ArrayBuffer | ArrayBufferView, sender: Conn) {
    if (typeof raw !== "string") return;
    let message: ClientMessage;
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }

    const verified = this.verifiedName(sender);
    if (!verified) return;

    // Ephemerals (emoji, shuffle method notice): only relays, without
    // touching the game state or requiring the turn owner.
    if (message.type === "emoji" || message.type === "shuffle_announce") {
      this.room.broadcast(raw, [sender.id]);
      return;
    }

    if ("playerId" in message && message.playerId !== verified) return;

    await this.applyClientMessage(message);
  }
}

