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
import { type FodinhaLobby, MIN_PLAYERS, emptyLobby, leaveSeat, onlyConnected, reorderSeats, setSeatConnected, takeSeat } from "../src/lib/game/lobby";
import { ClientMessage, ServerMessage } from "../src/lib/game/party-protocol";
import { fodinhaView } from "../src/lib/game/view";
import { AUTH_UNAVAILABLE_CLOSE_CODE, type MoveFailedMessage, UNAUTHORIZED_CLOSE_CODE } from "../src/lib/party-codes";
import { RoomLink, type TravelGroup, describeRoom } from "./room-link";
import { type AdminEnv, serverWriteHeaders } from "./supabaseAdmin";
import { userOfToken } from "./supabaseAuth";
import { type WakeEnv, wakeSupabase } from "./supabaseWake";

const STATE_KEY = "state";
const LOBBY_KEY = "lobby";

// Whoever drops keeps the seat for this long (a refresh doesn't cost it); coming from a room of another game, a
// little longer. Same values as the other games (party/game-room.ts).
const SEAT_GRACE_MS = 15_000;
const ARRIVAL_GRACE_MS = 30_000;
const MAX_AVATAR_URL_LENGTH = 600;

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
  /** The waiting room, which is also who plays the next match (src/lib/game/lobby.ts). */
  lobby: FodinhaLobby = emptyLobby();
  private readonly link: RoomLink;
  private graceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  // Goes up when the room starts from scratch: a trick still being shown must not bring the old match back.
  private generation = 0;

  constructor(readonly room: RoomPort) {
    this.link = new RoomLink(room);
  }

  private get env(): Env {
    return this.room.env as unknown as Env;
  }

  // Loads the game this room already had (it survives restarts/eviction of the room server). It lives in the
  // room's own storage: it used to be the Supabase `rooms` table, readable and writable with the public key,
  // which exposed every hand and let anyone overwrite a game.
  async onStart() {
    await this.link.restore();
    this.state = (await this.room.storage.get<GameState | null>(STATE_KEY)) ?? null;
    // Connections don't survive a restart: everybody has a moment to come back to their seat.
    const lobby = (await this.room.storage.get<FodinhaLobby | null>(LOBBY_KEY)) ?? emptyLobby();
    this.lobby = { ...lobby, players: lobby.players.map((p) => ({ ...p, connected: false })) };
    for (const p of this.lobby.players) this.startGrace(p.id, SEAT_GRACE_MS);
    // Timers don't survive it either: without these the match would wait forever on the scoreboard or on a bot's turn.
    if (this.state?.phase === "round_end") this.scheduleAdvance(LAST_TRICK_REVEAL_MS + SCOREBOARD_MS);
    else this.scheduleBotTurnIfNeeded();
  }

  // GET /parties/main/<room>: is this room in use? The lobby asks before creating a room (so
  // a new code doesn't land on someone else's). Says nothing else about the game.
  async onRequest(request: Request) {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS" };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers: cors });
    // A code is taken as soon as somebody waits in the room, and while it sends its old group to another one.
    const exists = this.state !== null || this.lobby.players.length > 0 || this.movedAway();
    const body = { exists, phase: this.state?.phase ?? null };
    return new Response(JSON.stringify(body), { headers: { ...cors, "content-type": "application/json", "cache-control": "no-store" } });
  }

  // Checks the Supabase access token (party/supabaseAuth.ts) and that the claimed playerId is its owner.
  async onConnect(connection: Conn, ctx: ConnContext) {
    const url = new URL(ctx.request.url);
    const token = url.searchParams.get("token");
    const claimedName = url.searchParams.get("playerId");
    if (!token || !claimedName) {
      connection.close(UNAUTHORIZED_CLOSE_CODE, "missing auth");
      return;
    }
    const auth = await userOfToken(this.env, token);
    if ("error" in auth) {
      if (auth.error === "unavailable") {
        // Supabase itself is failing (maybe a paused project): ask for a restore (no-op without the token).
        void wakeSupabase(this.env).catch(() => {});
        connection.close(AUTH_UNAVAILABLE_CLOSE_CODE, "auth_unavailable");
      } else connection.close(UNAUTHORIZED_CLOSE_CODE, "unauthorized");
      return;
    }
    if (auth.username !== claimedName) {
      connection.close(UNAUTHORIZED_CLOSE_CODE, "identity mismatch");
      return;
    }
    connection.setState({ username: auth.username });

    if (this.movedAway()) {
      this.link.sendTo(connection);
      return;
    }
    connection.send(this.lobbyMessage());
    if (this.state) this.sendState(connection, this.state);
    this.report();
  }

  onClose(connection: Conn) {
    this.dropped(connection);
  }

  onError(connection: Conn) {
    this.dropped(connection);
  }

  // ── Waiting room ─────────────────────────────────────────────────────────

  /** Verified names with an open connection (players and people watching). */
  private connectedNames(except?: string): Set<string> {
    const names = new Set<string>();
    for (const c of this.room.getConnections<{ username?: string }>()) {
      if (c.id !== except && c.state?.username) names.add(c.state.username);
    }
    return names;
  }

  private dropped(connection: Conn) {
    const username = this.verifiedName(connection);
    // Everybody went to another room: nobody "dropped", the seats here mean nothing anymore.
    if (!username || this.link.isMoved) return;
    if (!this.connectedNames(connection.id).has(username) && this.lobby.players.some((p) => p.id === username)) {
      this.setLobby(setSeatConnected(this.lobby, username, false), connection.id);
      this.startGrace(username, SEAT_GRACE_MS);
    } else this.report(connection.id);
  }

  /** The seat of someone who dropped is kept for `ms`; during a match, whoever is playing it keeps the seat until the end. */
  private startGrace(username: string, ms: number) {
    this.clearGrace(username);
    this.graceTimers.set(
      username,
      setTimeout(() => {
        this.graceTimers.delete(username);
        if (this.lobby.players.some((p) => p.id === username && !p.connected) && !this.isPlaying(username)) {
          this.setLobby(leaveSeat(this.lobby, username));
        }
      }, ms)
    );
  }

  private clearGrace(username: string) {
    const timer = this.graceTimers.get(username);
    if (timer) clearTimeout(timer);
    this.graceTimers.delete(username);
  }

  /** Is this person at the table of the match that is on right now? */
  private isPlaying(id: string): boolean {
    return !!this.state && this.state.phase !== "game_over" && this.state.players.some((p) => p.id === id);
  }

  private lobbyMessage(): string {
    return JSON.stringify({ type: "lobby", lobby: this.lobby } satisfies ServerMessage);
  }

  private setLobby(next: FodinhaLobby, closing?: string) {
    this.lobby = next;
    void this.room.storage.put(LOBBY_KEY, next);
    this.room.broadcast(this.lobbyMessage(), closing ? [closing] : []);
    this.report(closing);
  }

  /** The host starts the first match; after one ended, anyone at the table starts the next. Only who is here plays. */
  private async startFromLobby(username: string) {
    const mayStart = this.state ? this.lobby.players.some((p) => p.id === username) : this.lobby.hostId === username;
    if (!mayStart || (this.state && this.state.phase !== "game_over")) return;
    const lobby = onlyConnected(this.lobby);
    if (lobby.players.length < MIN_PLAYERS) return;
    this.setLobby(lobby);
    await this.applyClientMessage({ type: "start_game", players: lobby.players });
  }

  // ── Other rooms: changing game and the live room list (party/room-link.ts) ──

  private movedAway(): boolean {
    return this.link.destination(() => this.startOver()) !== null;
  }

  /** Back to an empty waiting room, as if the room had just been created. */
  private startOver() {
    this.generation++;
    for (const t of this.graceTimers.values()) clearTimeout(t);
    this.graceTimers.clear();
    this.state = null;
    this.lobby = emptyLobby();
    void this.room.storage.put(STATE_KEY, null);
    void this.room.storage.put(LOBBY_KEY, null);
  }

  private async changeGame(by: string, target: unknown): Promise<string | null> {
    const travelers = this.lobby.players.filter((p) => p.connected || this.graceTimers.has(p.id)).map(({ id, avatarUrl }) => ({ id, avatarUrl }));
    const error = await this.link.changeGame(by, target, this.lobby.hostId, travelers);
    if (!error) this.startOver();
    return error;
  }

  receiveGroup(group: TravelGroup): boolean {
    const free = this.movedAway() || (this.connectedNames().size === 0 && this.graceTimers.size === 0 && (!this.state || this.state.phase === "game_over"));
    if (!free) return false;
    this.startOver();
    this.link.clearMoved();
    let lobby = this.lobby;
    for (const p of group.players) lobby = setSeatConnected(takeSeat(lobby, p), p.id, false);
    this.setLobby(lobby);
    for (const p of group.players) this.startGrace(p.id, ARRIVAL_GRACE_MS);
    return true;
  }

  private report(closing?: string) {
    if (this.link.isMoved) return;
    const phase = !this.state ? "open" : this.state.phase === "game_over" ? "over" : "playing";
    // During a match the table is the match's; whoever arrived later is only watching until the next one.
    const seats = this.state ? this.state.players.map((p) => ({ ...p, connected: true })) : this.lobby.players;
    this.link.report(describeRoom({ phase, hostId: this.lobby.hostId, players: seats }, phase, this.connectedNames(closing)));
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
    this.report();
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
      // Half of the PLAYERS who are here decide: people watching don't count (and don't make it harder).
      const here = this.connectedNames();
      const connectedCount = this.state.players.filter((p) => here.has(p.id)).length;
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
            const match = this.generation;
            const holdMs = winnerId === message.playerId ? TRICK_SELF_WIN_REVEAL_MS : TRICK_REVEAL_MS;
            this.room.broadcast(JSON.stringify({ type: "trick_result", winnerId, cards: completedCards }));
            setTimeout(async () => {
              // The match may have ended during the hold: the group changed games, or voted to end it.
              if (match !== this.generation || this.state?.phase === "game_over") return;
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

    if (this.movedAway()) {
      this.link.sendTo(sender);
      return;
    }

    switch (message.type) {
      case "join": {
        this.clearGrace(verified);
        const avatarUrl = typeof message.avatarUrl === "string" && message.avatarUrl.length <= MAX_AVATAR_URL_LENGTH ? message.avatarUrl : null;
        this.setLobby(takeSeat(this.lobby, { id: verified, avatarUrl }));
        return;
      }
      case "leave":
        this.clearGrace(verified);
        this.setLobby(this.isPlaying(verified) ? setSeatConnected(this.lobby, verified, false) : leaveSeat(this.lobby, verified));
        return;
      case "reorder":
        if (Array.isArray(message.order) && this.lobby.players.some((p) => p.id === verified)) this.setLobby(reorderSeats(this.lobby, message.order));
        return;
      case "start":
        await this.startFromLobby(verified);
        return;
      case "change_game": {
        const error = await this.changeGame(verified, message.game);
        if (error) sender.send(JSON.stringify({ type: "move_failed", error } satisfies MoveFailedMessage));
        return;
      }
    }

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

