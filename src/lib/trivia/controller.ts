// Controller of a Trivia room: host settings, answers (timed by the server's clock), the bots' answers and the pace of the
// match (get ready, question, reveal, ranking).

import { SeatController } from "@/lib/roomkit/controller";
import { type Seat, fail } from "@/lib/roomkit/seats";
import { MAX_PLAYERS, MIN_PLAYERS, TIMING } from "./config";
import {
  type TriviaClientMessage,
  type TriviaPlayer,
  type TriviaResult,
  type TriviaState,
  advance,
  allReady,
  answer,
  askNext,
  closeQuestion,
  newPlayer,
  openQuestion,
  returnToLobby,
  setCount,
  setSeconds,
  setThemes,
  startGame,
  waitingFor,
} from "./engine";

export class TriviaController extends SeatController<TriviaPlayer, TriviaState, TriviaClientMessage> {
  protected readonly seats = {
    min: MIN_PLAYERS,
    max: MAX_PLAYERS,
    botNames: ["Robô Sabe-tudo", "Robô Enciclopédia", "Robô Palpite", "Robô Curioso", "Robô Almanaque", "Robô Gabarito", "Robô Chutômetro", "Robô Neurônio", "Robô Atlas"],
  };

  protected newPlayer(seat: Seat) {
    return newPlayer(seat);
  }
  protected start(state: TriviaState) {
    return startGame(state, this.rng, this.clock());
  }
  protected toLobby(state: TriviaState) {
    return returnToLobby(state);
  }
  /** Back to an empty room: the time of the moment starts over. */
  protected refreshed(state: TriviaState): TriviaState {
    const now = this.clock();
    if (state.phase === "ready") return { ...state, deadline: now + TIMING.READY_MS };
    if (state.phase === "question") return { ...state, openedAt: now, deadline: now + state.seconds * 1000 };
    if (state.phase === "reveal") return { ...state, deadline: now + TIMING.REVEAL_MS };
    if (state.phase === "ranking") return { ...state, deadline: now + TIMING.RANKING_MS };
    return state;
  }

  protected play(id: string, m: TriviaClientMessage): TriviaResult {
    const s = this.state;
    if (m.type === "answer") return answer(s, id, m.no, m.option, this.clock() - s.openedAt);
    if (m.type === "next") return askNext(s, id, m.no);
    if (m.type !== "set_themes" && m.type !== "set_count" && m.type !== "set_seconds") return fail("unknown_message");
    if (s.hostId !== id) return fail("not_host");
    if (m.type === "set_themes") return setThemes(s, m.themes);
    return m.type === "set_count" ? setCount(s, m.count) : setSeconds(s, m.seconds);
  }

  protected schedule() {
    const s = this.state;
    const now = this.clock();
    const left = s.deadline - now;
    if (s.phase === "ready") return this.after(left, () => openQuestion(this.state, this.rng, this.clock()));
    if (s.phase !== "question") return this.after(allReady(s) ? 0 : left, () => advance(this.state, this.clock()));

    const missing = waitingFor(s);
    if (missing.length === 0) return this.after(Math.min(left, TIMING.CLOSE_MS), () => closeQuestion(this.state, this.clock()));
    this.after(left, () => closeQuestion(this.state, this.clock()));
    // The next bot to answer, by its own plan. When no person is left to answer it comes right away, but it still scores
    // by the time it had planned.
    const next = s.plan.filter((b) => missing.some((p) => p.id === b.id)).sort((a, b) => a.ms - b.ms)[0];
    if (!next) return;
    const people = missing.some((p) => !p.bot);
    const wait = s.openedAt + next.ms - now;
    this.after(people ? wait : Math.min(wait, TIMING.BOT_HURRY_MS), () => answer(this.state, next.id, this.state.no, next.choice, next.ms));
  }
}
