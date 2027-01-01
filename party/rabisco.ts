import { RabiscoController } from "../src/lib/rabisco/controller";
import { createLobby, toView, type RabiscoState } from "../src/lib/rabisco/engine";
import type { InkOp, Shape } from "../src/lib/rabisco/ink";
import type { RabiscoServerMessage } from "../src/lib/rabisco/protocol";
import type { ControllerHooks, RoomController } from "./game-room";
import type { Conn, ConnContext } from "./room-types";
import { SeatRoom } from "./seat-room";

// Rabisco room server ("Rabisco" binding in wrangler.jsonc). Rules and timers are in src/lib/rabisco; authentication, rooms,
// reconnection and history come from GameRoom (party/game-room.ts).
//
// The DRAWING travels apart from the state, because a pen moves some 25 times per second:
//  • "ink": one movement, relayed to everybody but the connection it came from (which already painted it);
//  • "canvas": the whole drawing, for whoever arrives, for everybody on a new turn (a clean paper) and for a drawer whose
//    copy went out of step (a refused movement).
// It is saved under its own key, at most once per SAVE_EVERY_MS, so a restart of the room doesn't erase it.

const DRAWING_KEY = "drawing";
const SAVE_EVERY_MS = 1000;

interface SavedDrawing {
  game: number;
  turn: number;
  shapes: Shape[];
}

const nameOf = (c: Conn) => (c.state as { username?: string } | null)?.username;

export default class RabiscoRoom extends SeatRoom<RabiscoState> {
  // `declare`: createController runs inside the base constructor, before the initializers of this class would.
  private declare saveTimer: ReturnType<typeof setTimeout> | undefined;
  /** Connection of the movement being applied right now. */
  private declare pen: string | undefined;
  private declare shownTurn: string | undefined;

  protected createController(hooks: ControllerHooks<RabiscoState>): RoomController<RabiscoState> {
    this.shownTurn = undefined; // a room that starts over counts its matches from one again
    return new RabiscoController(createLobby(), {
      ...hooks,
      speed: this.speed("RABISCO_SPEED"),
      onChange: (state) => {
        hooks.onChange(state);
        const turn = `${state.gameNumber}/${state.turnNo}`;
        if (turn === this.shownTurn) return;
        this.shownTurn = turn;
        this.sendAll(this.canvas());
        this.saveSoon();
      },
      onInk: (turn, op) => this.inked(turn, op),
    });
  }

  private get drawing(): RabiscoController {
    return this.controller as unknown as RabiscoController;
  }

  protected emptyLobby() {
    return createLobby();
  }

  protected stateMessage(state: RabiscoState, viewer: string | null) {
    return JSON.stringify({ type: "state", state: toView(state, viewer), now: this.now() } satisfies RabiscoServerMessage);
  }

  protected historyPrefix() {
    return "RABISCO:";
  }

  protected historyRow(state: RabiscoState) {
    if (!state.standings || !state.winnerId) return null;
    const winner = state.players.find((p) => p.id === state.winnerId);
    return {
      winner_name: winner?.name ?? state.standings[0].name,
      players_summary: state.standings.map((s) => ({ name: s.name, score: s.score })),
    };
  }

  // ── The drawing ──────────────────────────────────────────────────────────

  private canvas(): string {
    return JSON.stringify({ type: "canvas", turn: this.controller.state.turnNo, shapes: this.drawing.shapes } satisfies RabiscoServerMessage);
  }

  /** To everybody whose login was already verified (the others get the whole drawing when that ends). */
  private sendAll(message: string, except?: string) {
    for (const c of this.room.getConnections()) if (c.id !== except && nameOf(c)) c.send(message);
  }

  private inked(turn: number, op: InkOp) {
    this.sendAll(JSON.stringify({ type: "ink", turn, op } satisfies RabiscoServerMessage), this.pen);
    this.saveSoon();
  }

  private saveSoon() {
    if (this.saveTimer !== undefined) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = undefined;
      const { gameNumber, turnNo } = this.controller.state;
      void this.room.storage.put(DRAWING_KEY, { game: gameNumber, turn: turnNo, shapes: this.drawing.shapes } satisfies SavedDrawing);
    }, SAVE_EVERY_MS);
  }

  async onStart() {
    await super.onStart();
    const saved = await this.room.storage.get<SavedDrawing>(DRAWING_KEY);
    const { gameNumber, turnNo } = this.controller.state;
    if (saved && turnNo > 0 && saved.game === gameNumber && saved.turn === turnNo) this.drawing.shapes = saved.shapes;
    this.shownTurn = `${gameNumber}/${turnNo}`;
  }

  async onConnect(connection: Conn, ctx: ConnContext) {
    await super.onConnect(connection, ctx);
    if (nameOf(connection)) connection.send(this.canvas());
  }

  async onMessage(raw: string | ArrayBuffer | ArrayBufferView, sender: Conn) {
    const ink = typeof raw === "string" && raw.includes('"ink"') ? parseInk(raw) : null;
    if (!ink) return super.onMessage(raw, sender);
    // Nobody draws before their login is verified: the drawing they are about to receive is the one that counts.
    const who = nameOf(sender);
    if (!who) return;
    this.pen = sender.id;
    const result = this.drawing.dispatch(who, ink as never);
    this.pen = undefined;
    if (result.ok) return;
    // Out of step (or over the limits): the server's drawing is the good one.
    sender.send(result.error === "ink_refused" ? this.canvas() : JSON.stringify({ type: "error", error: result.error } satisfies RabiscoServerMessage));
  }
}

function parseInk(raw: string): { type: "ink" } | null {
  try {
    const m = JSON.parse(raw);
    return m?.type === "ink" ? m : null;
  } catch {
    return null;
  }
}
