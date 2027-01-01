// Controller of a Minigolfe room: counts each ball when it stops, putts for the robots, and closes the hole and the
// scorecard when the time is over. Several balls roll at once, so several timers are waiting at any moment.

import { SeatController } from "@/lib/roomkit/controller";
import { type Seat, fail } from "@/lib/roomkit/seats";
import { choosePutt } from "./bot";
import {
  MAX_PLAYERS, MIN_PLAYERS, type MinigolfeClientMessage, type MinigolfePlayer, type MinigolfeState, TIMING,
  callTime, currentHole, goOn, land, newPlayer, nextLanding, putt, ready, returnToLobby, setHoles, startGame,
} from "./engine";

export class MinigolfeController extends SeatController<MinigolfePlayer, MinigolfeState, MinigolfeClientMessage> {
  protected readonly seats = { min: MIN_PLAYERS, max: MAX_PLAYERS, botNames: ["Robô Taquinho", "Robô Birdie", "Robô Grama", "Robô Bandeira", "Robô Areia", "Robô Putter", "Robô Tacada"] };
  /** When each robot putts: decided once per putt, so that the others playing around it do not make it start over. */
  private readonly botPlans = new Map<string, { turn: string; at: number }>();

  protected newPlayer(seat: Seat) {
    return newPlayer(seat);
  }
  protected start(state: MinigolfeState) {
    return startGame(state, this.rng, this.clock());
  }
  protected toLobby(state: MinigolfeState) {
    return returnToLobby(state);
  }
  protected refreshed(state: MinigolfeState): MinigolfeState {
    if (state.phase === "playing") return { ...state, deadline: this.clock() + TIMING.HOLE_MS };
    return state.phase === "card" ? { ...state, deadline: this.clock() + TIMING.CARD_MS } : state;
  }

  protected play(id: string, m: MinigolfeClientMessage) {
    if (m.type === "set_holes") return this.state.hostId === id ? setHoles(this.state, m.holes) : fail("not_host");
    if (m.type === "putt") return putt(this.state, id, m.vx, m.vy, m.at, this.clock());
    if (m.type === "ready") return ready(this.state, id, this.clock());
    return fail("unknown_message");
  }

  protected schedule() {
    const s = this.state;
    const now = this.clock();
    const late = (ms: number, act: (state: MinigolfeState, now: number) => MinigolfeState) =>
      this.after(ms - now, () => ({ ok: true, state: act(this.state, Math.max(this.clock(), ms)) }));

    if (s.phase === "card") return late(s.deadline, goOn);

    const landing = nextLanding(s);
    if (landing !== null) late(landing, land);
    const waiting = s.players.filter((p) => !p.done);
    const missing = waiting.filter((p) => !p.rolling);
    if (missing.length > 0) late(s.deadline, callTime);
    // Nobody who is here is still playing: no point in waiting for the whole clock.
    if (missing.length > 0 && missing.length === waiting.length && missing.every((p) => !p.bot && !p.connected)) {
      late(now + TIMING.AWAY_MS, (state, at) => callTime(state, at, (p) => !p.bot && !p.connected));
    }
    const hurry = waiting.every((p) => p.bot);
    for (const p of missing) if (p.bot) this.planBot(p, now, hurry);
  }

  private planBot(p: MinigolfePlayer, now: number, hurry: boolean) {
    const turn = `${this.state.gameNumber}/${this.state.hole}/${p.strokes}`;
    let plan = this.botPlans.get(p.id);
    if (plan?.turn !== turn) plan = { turn, at: now + TIMING.BOT_MIN_MS + this.rng() * (TIMING.BOT_MAX_MS - TIMING.BOT_MIN_MS) };
    if (hurry) plan = { turn, at: Math.min(plan.at, now + TIMING.BOT_HURRY_MS) };
    this.botPlans.set(p.id, plan);
    this.after(plan.at - now, () => {
      const s = this.state;
      const at = Math.floor(this.clock() - s.startedAt);
      const v = choosePutt(currentHole(s), p.ball, at, p.bot!, this.rng);
      return putt(s, p.id, v.x, v.y, at, this.clock());
    });
  }
}
