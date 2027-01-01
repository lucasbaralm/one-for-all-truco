// Rules of Conchavo (bluffing, 2 to 6 people) as pure functions over a ConchavoState, same mold as the other games: the
// room server (party/conchavo.ts) is the authority and runs this code.
//
// How to play:
//  • Everybody starts with 2 allies face down and 2 coins. On your turn you do ONE thing: a plain one (bico, vaquinha,
//    escândalo) or one of a character, by SAYING you have it. You may be lying.
//  • Anybody can doubt. If the character is there, it is shown and swapped for a new card, and whoever doubted loses an
//    ally; if it was a lie, the liar loses one and the action doesn't happen (what was paid comes back).
//  • Some actions can be stopped by claiming the right character, and that claim can be doubted as well.
//  • Out of allies, out of the game. The last one with an ally wins.
//
// Hands and the deck are secret: what goes to the clients is toView(state, who).

import {
  ACTIONS,
  ACTION_KINDS,
  ActionKind,
  BICO_GAIN,
  Char,
  DECK,
  HAT_RIVALS,
  MUST_SCANDAL,
  RANSOM,
  TRAMBIQUE_TAKE,
  VAQUINHA_GAIN,
  charOf,
} from "./cards";
import { TIMING } from "./timing";

export type BotLevel = "easy" | "medium" | "hard";
export const BOT_LEVELS: readonly BotLevel[] = ["easy", "medium", "hard"];
export type ConchavoPhase = "lobby" | "playing" | "game_over";

export const BOT_PREFIX = "bot:";
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const HAND_SIZE = 2;
export const START_COINS = 2;
/** Changes when the saved state format changes (an old room goes back to the lobby instead of breaking). */
export const CONCHAVO_VERSION = 1;

type Rng = () => number;
/** What every move needs from outside: the draw and the server clock. */
export interface Ctx {
  rng: Rng;
  now: number;
}

export interface ConchavoStats {
  /** Characters I claimed without having them. */
  bluffs: number;
  /** Of those, how many were caught. */
  caught: number;
  /** Doubts of mine that were right / wrong. */
  rightDoubts: number;
  wrongDoubts: number;
  /** Allies of others that my actions took. */
  hits: number;
}
export const emptyStats = (): ConchavoStats => ({ bluffs: 0, caught: 0, rightDoubts: 0, wrongDoubts: 0, hits: 0 });

export interface ConchavoPlayer {
  id: string;
  name: string;
  avatarUrl?: string | null;
  bot?: BotLevel;
  connected: boolean;
  coins: number;
  /** Allies face down, SECRET. */
  hand: number[];
  /** Allies that already left, face up. */
  lost: number[];
}

/** The action on the table. */
export interface Pending {
  action: ActionKind;
  actor: string;
  target: string | null;
  block: { by: string; char: Char } | null;
}

export type LossReason = "wrong_doubt" | "bluff" | "escandalo" | "boiada";
/** What happens after somebody loses an ally. */
type Next =
  /** The action was proven: whoever can stop it gets one more chance. */
  | "window"
  | "resolve"
  /** The action didn't happen: what was paid comes back. */
  | "cancel"
  | "end";

export type Step =
  | { k: "action" }
  /** An action was declared. `doubt` = it is a character's (can be doubted). */
  | { k: "react"; doubt: boolean; waiting: string[] }
  /** Somebody stopped it by claiming a character. */
  | { k: "block"; waiting: string[] }
  | { k: "lose"; who: string; why: LossReason; next: Next }
  /** The target of the stampede: pay or lose an ally. */
  | { k: "ransom"; who: string }
  /** The blessing: `drawn` came from the deck, one card goes back. */
  | { k: "swap"; who: string; drawn: number };

export type ConchavoEvent =
  | { t: "start"; p: string }
  | { t: "declare"; p: string; action: ActionKind; target: string | null }
  | { t: "block"; p: string; char: Char; action: ActionKind; actor: string }
  /** `proven` = the character was there. */
  | { t: "doubt"; by: string; of: string; char: Char; proven: boolean }
  | { t: "lost"; p: string; char: Char; why: LossReason; out: boolean }
  | { t: "coins"; p: string; action: ActionKind; gain: number; from: { p: string; n: number }[] }
  /** `char` only reaches whoever peeked and whoever was peeked at. */
  | { t: "peek"; p: string; target: string; char: Char | null }
  | { t: "ransom"; p: string }
  | { t: "swap"; p: string }
  | { t: "blocked"; p: string; action: ActionKind; actor: string };

export interface Standing extends ConchavoStats {
  playerId: string;
  name: string;
  /** 1 = the winner. */
  place: number;
  /** Allies left. */
  allies: number;
}

export interface ConchavoState {
  version: number;
  phase: ConchavoPhase;
  players: ConchavoPlayer[];
  hostId: string | null;
  /** Whose turn it is. */
  turn: string | null;
  step: Step;
  /** Goes up on every new step: an answer carries it, so a late click never lands on another decision. */
  stepNo: number;
  deadline: number;
  pending: Pending | null;
  /** Server secret. */
  deck: number[];
  /** Cards somebody saw, SECRET of whoever saw them. Dropped when the owner may have changed cards. */
  peeks: { by: string; of: string; card: number }[];
  /** In the order they fell. */
  fallen: string[];
  events: ConchavoEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
  stats: Record<string, ConchavoStats>;
}

export type Result = { ok: true; state: ConchavoState } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const ok = (state: ConchavoState): Result => ({ ok: true, state });

export function createLobby(): ConchavoState {
  return {
    version: CONCHAVO_VERSION,
    phase: "lobby",
    players: [],
    hostId: null,
    turn: null,
    step: { k: "action" },
    stepNo: 0,
    deadline: 0,
    pending: null,
    deck: [],
    peeks: [],
    fallen: [],
    events: [],
    eventSeq: 0,
    winnerId: null,
    standings: null,
    gameNumber: 0,
    stats: {},
  };
}

// ── Lobby ──────────────────────────────────────────────────────────────────

function pickHost(players: ConchavoPlayer[], current: string | null): string | null {
  if (players.some((p) => p.id === current && !p.bot)) return current;
  return players.find((p) => !p.bot)?.id ?? null;
}

const newPlayer = (id: string, name: string, avatarUrl: string | null, bot?: BotLevel): ConchavoPlayer => ({ id, name, avatarUrl, bot, connected: true, coins: 0, hand: [], lost: [] });

export function joinLobby(state: ConchavoState, who: { id: string; name: string; avatarUrl?: string | null }): Result {
  const avatarUrl = who.avatarUrl ?? null;
  if (state.players.some((p) => p.id === who.id)) {
    return ok({
      ...state,
      players: state.players.map((p) => (p.id === who.id ? { ...p, name: who.name, avatarUrl, connected: true } : p)),
      hostId: pickHost(state.players, state.hostId),
    });
  }
  if (state.phase !== "lobby") return fail("game_in_progress");
  if (state.players.length >= MAX_PLAYERS) return fail("room_full");
  const players = [...state.players, newPlayer(who.id, who.name, avatarUrl)];
  return ok({ ...state, players, hostId: pickHost(players, state.hostId) });
}

export function setPlayerConnected(state: ConchavoState, id: string, connected: boolean): ConchavoState {
  const p = state.players.find((x) => x.id === id && !x.bot);
  if (!p || p.connected === connected) return state;
  return { ...state, players: state.players.map((x) => (x.id === id ? { ...x, connected } : x)) };
}

/** Removes from the lobby; in a running match it only marks as disconnected (the server decides for them). */
export function removePlayer(state: ConchavoState, id: string): ConchavoState {
  if (state.phase !== "lobby") return setPlayerConnected(state, id, false);
  const players = state.players.filter((p) => p.id !== id);
  return { ...state, players, hostId: pickHost(players, state.hostId) };
}

const BOT_NAMES = ["Robô Tonho", "Robô Zefa", "Robô Chico", "Robô Nena", "Robô Bento", "Robô Rosa"];

export function addBot(state: ConchavoState, level: BotLevel): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!BOT_LEVELS.includes(level)) return fail("bad_level");
  if (state.players.length >= MAX_PLAYERS) return fail("room_full");
  let n = 1;
  while (state.players.some((p) => p.id === `${BOT_PREFIX}${n}`)) n++;
  return ok({ ...state, players: [...state.players, newPlayer(`${BOT_PREFIX}${n}`, BOT_NAMES[(n - 1) % BOT_NAMES.length], null, level)] });
}

export function setBotLevel(state: ConchavoState, botId: string, level: BotLevel): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!BOT_LEVELS.includes(level)) return fail("bad_level");
  if (!state.players.some((p) => p.id === botId && p.bot)) return fail("not_a_bot");
  return ok({ ...state, players: state.players.map((p) => (p.id === botId ? { ...p, bot: level } : p)) });
}

export const canStart = (state: ConchavoState) => state.phase === "lobby" && state.players.length >= MIN_PLAYERS;

// ── Pieces ─────────────────────────────────────────────────────────────────
// Below, a move works on a copy (`draft`) and changes it in place: one move may chain several things (a doubt, a card
// leaving, the action happening, the next turn), and each function continues from where the previous one stopped.

function shuffle(cards: number[], rng: Rng) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
}

const isIn = (p: ConchavoPlayer | undefined): p is ConchavoPlayer => !!p && p.hand.length > 0;
export const playerOf = (state: ConchavoState, id: string | null) => state.players.find((p) => p.id === id);
/** Whoever still has an ally, in seat order starting after `from`. */
export function rivalsOf(state: ConchavoState, from: string): ConchavoPlayer[] {
  const i = state.players.findIndex((p) => p.id === from);
  return [...state.players.slice(i + 1), ...state.players.slice(0, Math.max(0, i))].filter(isIn);
}
const has = (p: ConchavoPlayer, char: Char) => p.hand.some((c) => charOf(c) === char);

const draftOf = (state: ConchavoState): ConchavoState => ({ ...structuredClone(state), events: [], eventSeq: state.eventSeq + 1 });

function bump(s: ConchavoState, id: string, field: keyof ConchavoStats) {
  s.stats[id] = { ...(s.stats[id] ?? emptyStats()) };
  s.stats[id][field]++;
}

const STEP_MS: Record<Step["k"], number> = {
  action: TIMING.ACTION_MS,
  react: TIMING.REACT_MS,
  block: TIMING.REACT_MS,
  lose: TIMING.CHOICE_MS,
  ransom: TIMING.CHOICE_MS,
  swap: TIMING.CHOICE_MS,
};

function goTo(s: ConchavoState, step: Step, ctx: Ctx) {
  s.step = step;
  s.stepNo++;
  s.deadline = ctx.now + STEP_MS[step.k];
}

function nextTurn(s: ConchavoState, ctx: Ctx) {
  s.pending = null;
  s.turn = rivalsOf(s, s.turn!)[0].id;
  goTo(s, { k: "action" }, ctx);
}

function finish(s: ConchavoState) {
  const winner = s.players.find(isIn)!;
  const order = [winner.id, ...[...s.fallen].reverse()];
  s.phase = "game_over";
  s.pending = null;
  s.turn = null;
  s.deadline = 0;
  s.stepNo++;
  s.winnerId = winner.id;
  s.standings = order.map((id, i) => {
    const p = playerOf(s, id)!;
    return { ...emptyStats(), ...s.stats[id], playerId: id, name: p.name, place: i + 1, allies: p.hand.length };
  });
}

export function startGame(state: ConchavoState, ctx: Ctx): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.players.length < MIN_PLAYERS) return fail("not_enough_players");
  const s = draftOf(state);
  s.phase = "playing";
  s.deck = [...DECK];
  shuffle(s.deck, ctx.rng);
  for (const p of s.players) {
    p.coins = START_COINS;
    p.hand = s.deck.splice(-HAND_SIZE);
    p.lost = [];
  }
  Object.assign(s, { peeks: [], fallen: [], pending: null, winnerId: null, standings: null, stats: {}, gameNumber: s.gameNumber + 1 });
  s.turn = s.players[Math.floor(ctx.rng() * s.players.length)].id;
  s.events.push({ t: "start", p: s.turn });
  goTo(s, { k: "action" }, ctx);
  return ok(s);
}

/** Goes back to the lobby after the match (rematch), keeping the bots and whoever is still connected. */
export function returnToLobby(state: ConchavoState): ConchavoState {
  const players = state.players.filter((p) => p.connected).map((p) => ({ ...p, coins: 0, hand: [], lost: [] }));
  return { ...createLobby(), players, hostId: pickHost(players, state.hostId), eventSeq: state.eventSeq, stepNo: state.stepNo, gameNumber: state.gameNumber };
}

// ── What one may do ────────────────────────────────────────────────────────

export interface ActionOption {
  action: ActionKind;
  enabled: boolean;
  /** Rivals it can be aimed at (empty when it has no target). */
  targets: string[];
}

function canAim(action: ActionKind, target: ConchavoPlayer): boolean {
  if (action === "trambique") return target.coins > 0;
  if (action === "multa") return target.coins >= 2;
  return true;
}

/** The menu of the turn (drives the screen, the bots and the checks). Empty when it is not this person's turn to act. */
export function actionsFor(state: ConchavoState, id: string): ActionOption[] {
  const me = playerOf(state, id);
  if (state.phase !== "playing" || state.step.k !== "action" || state.turn !== id || !isIn(me)) return [];
  return ACTION_KINDS.map((action) => {
    const rule = ACTIONS[action];
    const targets = rule.target ? rivalsOf(state, id).filter((r) => canAim(action, r)).map((r) => r.id) : [];
    const enabled = me.coins >= rule.cost && (me.coins < MUST_SCANDAL || action === "escandalo") && (!rule.target || targets.length > 0);
    return { action, enabled, targets };
  });
}

/** The characters `id` may claim to stop what is on the table. */
export function blockersFor(state: ConchavoState, id: string): readonly Char[] {
  const { step, pending } = state;
  if (step.k !== "react" || !pending || !step.waiting.includes(id)) return [];
  const rule = ACTIONS[pending.action];
  return rule.anyBlocks || pending.target === id ? rule.blockers : [];
}

export function canDoubt(state: ConchavoState, id: string): boolean {
  const { step } = state;
  return (step.k === "block" && step.waiting.includes(id)) || (step.k === "react" && step.doubt && step.waiting.includes(id));
}

// ── The action ─────────────────────────────────────────────────────────────

export function declare(state: ConchavoState, id: string, action: ActionKind, target: string | null, ctx: Ctx): Result {
  if (state.phase !== "playing" || state.step.k !== "action") return fail("not_now");
  if (state.turn !== id) return fail("not_your_turn");
  const option = actionsFor(state, id).find((o) => o.action === action);
  if (!option) return fail("bad_action");
  const me = playerOf(state, id)!;
  if (!option.enabled) return fail(me.coins >= MUST_SCANDAL ? "must_scandal" : me.coins < ACTIONS[action].cost ? "no_coins" : "no_target");
  if (ACTIONS[action].target ? !option.targets.includes(target ?? "") : target !== null) return fail("bad_target");

  const s = draftOf(state);
  const actor = playerOf(s, id)!;
  const { char, cost } = ACTIONS[action];
  actor.coins -= cost;
  s.pending = { action, actor: id, target, block: null };
  s.events.push({ t: "declare", p: id, action, target });
  if (char && !has(actor, char)) bump(s, id, "bluffs");
  if (char) goTo(s, { k: "react", doubt: true, waiting: rivalsOf(s, id).map((p) => p.id) }, ctx);
  else openWindow(s, ctx);
  return ok(s);
}

/** Nobody (else) can doubt the action: only whoever can stop it still has a say. */
function openWindow(s: ConchavoState, ctx: Ctx) {
  const { action, actor, target } = s.pending!;
  const rule = ACTIONS[action];
  const waiting = rule.blockers.length === 0 ? [] : rivalsOf(s, actor).map((p) => p.id).filter((id) => rule.anyBlocks || id === target);
  if (waiting.length > 0) goTo(s, { k: "react", doubt: false, waiting }, ctx);
  else resolve(s, ctx);
}

function resolve(s: ConchavoState, ctx: Ctx) {
  const { action, actor: actorId, target: targetId } = s.pending!;
  const actor = playerOf(s, actorId)!;
  const target = playerOf(s, targetId);
  // The target fell along the way (a wrong doubt): there is nobody left to hit.
  if (ACTIONS[action].target && !isIn(target)) return nextTurn(s, ctx);

  const earn = (gain: number, from: { p: string; n: number }[] = []) => {
    actor.coins += gain;
    for (const f of from) playerOf(s, f.p)!.coins -= f.n;
    s.events.push({ t: "coins", p: actorId, action, gain, from });
    nextTurn(s, ctx);
  };
  switch (action) {
    case "bico":
      return earn(BICO_GAIN);
    case "vaquinha":
      return earn(VAQUINHA_GAIN);
    case "chapeu": {
      // The richest rivals pay (a stable sort: a tie goes to whoever sits closer); the house always adds one.
      const payers = rivalsOf(s, actorId).filter((p) => p.coins > 0).sort((a, b) => b.coins - a.coins).slice(0, HAT_RIVALS);
      return earn(payers.length + 1, payers.map((p) => ({ p: p.id, n: 1 })));
    }
    case "trambique": {
      const n = Math.min(TRAMBIQUE_TAKE, target!.coins);
      return earn(n, [{ p: target!.id, n }]);
    }
    case "multa":
      return earn(1, [{ p: target!.id, n: Math.floor(target!.coins / 2) }]);
    case "espiar": {
      const card = target!.hand[Math.floor(ctx.rng() * target!.hand.length)];
      s.peeks = [...s.peeks.filter((k) => k.by !== actorId || k.card !== card), { by: actorId, of: target!.id, card }];
      s.events.push({ t: "peek", p: actorId, target: target!.id, char: charOf(card) });
      return earn(1);
    }
    case "benzer":
      return goTo(s, { k: "swap", who: actorId, drawn: s.deck.pop()! }, ctx);
    case "escandalo":
      return loseOne(s, target!.id, "escandalo", "end", ctx);
    case "boiada":
      if (target!.coins >= RANSOM) return goTo(s, { k: "ransom", who: target!.id }, ctx);
      return loseOne(s, target!.id, "boiada", "end", ctx);
  }
}

/** `who` has to let an ally go: with only one there is nothing to choose. */
function loseOne(s: ConchavoState, who: string, why: LossReason, next: Next, ctx: Ctx) {
  const p = playerOf(s, who)!;
  if (p.hand.length === 1) reveal(s, p, p.hand[0], why, next, ctx);
  else goTo(s, { k: "lose", who, why, next }, ctx);
}

function reveal(s: ConchavoState, p: ConchavoPlayer, card: number, why: LossReason, next: Next, ctx: Ctx) {
  p.hand = p.hand.filter((c) => c !== card);
  p.lost.push(card);
  s.peeks = s.peeks.filter((k) => k.card !== card);
  const out = p.hand.length === 0;
  s.events.push({ t: "lost", p: p.id, char: charOf(card), why, out });
  if ((why === "escandalo" || why === "boiada") && s.pending) bump(s, s.pending.actor, "hits");
  if (out) {
    p.coins = 0;
    s.fallen.push(p.id);
    if (s.players.filter(isIn).length === 1) return finish(s);
  }
  if (next === "cancel") {
    const actor = playerOf(s, s.pending!.actor)!;
    if (isIn(actor)) actor.coins += ACTIONS[s.pending!.action].cost;
  }
  if (next === "window") {
    const target = s.pending!.target;
    if (target !== null && !isIn(playerOf(s, target))) nextTurn(s, ctx);
    else openWindow(s, ctx);
  } else if (next === "resolve") resolve(s, ctx);
  else nextTurn(s, ctx);
}

// ── Reactions ──────────────────────────────────────────────────────────────

export type Reply = { answer: "pass" } | { answer: "doubt" } | { answer: "block"; char: Char };

export function reply(state: ConchavoState, id: string, stepNo: number, r: Reply, ctx: Ctx): Result {
  const { step, pending } = state;
  if (state.phase !== "playing" || !pending || (step.k !== "react" && step.k !== "block") || stepNo !== state.stepNo) return fail("too_late");
  if (!step.waiting.includes(id)) return fail("not_your_call");

  if (r.answer === "pass") {
    const waiting = step.waiting.filter((w) => w !== id);
    // Still waiting for others: nothing happened yet, the step (and its clock) stays the same.
    if (waiting.length > 0) return ok({ ...state, step: { ...step, waiting } });
    const s = draftOf(state);
    if (step.k === "react") resolve(s, ctx);
    else {
      s.events.push({ t: "blocked", p: pending.block!.by, action: pending.action, actor: pending.actor });
      nextTurn(s, ctx);
    }
    return ok(s);
  }

  if (r.answer === "block") {
    if (!blockersFor(state, id).includes(r.char)) return fail("cannot_block");
    const s = draftOf(state);
    s.pending!.block = { by: id, char: r.char };
    s.events.push({ t: "block", p: id, char: r.char, action: pending.action, actor: pending.actor });
    if (!has(playerOf(s, id)!, r.char)) bump(s, id, "bluffs");
    goTo(s, { k: "block", waiting: rivalsOf(s, id).map((p) => p.id) }, ctx);
    return ok(s);
  }

  if (!canDoubt(state, id)) return fail("cannot_doubt");
  const s = draftOf(state);
  const claim = step.k === "block" ? pending.block! : { by: pending.actor, char: ACTIONS[pending.action].char! };
  const claimant = playerOf(s, claim.by)!;
  const proof = claimant.hand.find((c) => charOf(c) === claim.char);
  s.events.push({ t: "doubt", by: id, of: claim.by, char: claim.char, proven: proof !== undefined });
  if (proof === undefined) {
    bump(s, id, "rightDoubts");
    bump(s, claim.by, "caught");
    loseOne(s, claim.by, "bluff", step.k === "block" ? "resolve" : "cancel", ctx);
  } else {
    bump(s, id, "wrongDoubts");
    // The card everybody just saw goes back to the deck and another one takes its place.
    s.deck.push(proof);
    shuffle(s.deck, ctx.rng);
    claimant.hand = claimant.hand.map((c) => (c === proof ? s.deck.pop()! : c));
    s.peeks = s.peeks.filter((k) => k.of !== claimant.id);
    loseOne(s, id, "wrong_doubt", step.k === "block" ? "end" : "window", ctx);
  }
  return ok(s);
}

// ── Choices ────────────────────────────────────────────────────────────────

export function chooseLoss(state: ConchavoState, id: string, card: number, ctx: Ctx): Result {
  const { step } = state;
  if (state.phase !== "playing" || step.k !== "lose") return fail("not_now");
  if (step.who !== id) return fail("not_your_call");
  if (!playerOf(state, id)!.hand.includes(card)) return fail("bad_card");
  const s = draftOf(state);
  reveal(s, playerOf(s, id)!, card, step.why, step.next, ctx);
  return ok(s);
}

export function answerRansom(state: ConchavoState, id: string, pay: boolean, ctx: Ctx): Result {
  const { step } = state;
  if (state.phase !== "playing" || step.k !== "ransom") return fail("not_now");
  if (step.who !== id) return fail("not_your_call");
  const s = draftOf(state);
  if (pay) {
    playerOf(s, id)!.coins -= RANSOM;
    s.events.push({ t: "ransom", p: id });
    nextTurn(s, ctx);
  } else loseOne(s, id, "boiada", "end", ctx);
  return ok(s);
}

/** Ends the blessing: `card` (from the hand or the one just drawn) goes back to the deck. */
export function returnCard(state: ConchavoState, id: string, card: number, ctx: Ctx): Result {
  const { step } = state;
  if (state.phase !== "playing" || step.k !== "swap") return fail("not_now");
  if (step.who !== id) return fail("not_your_call");
  const me = playerOf(state, id)!;
  if (card !== step.drawn && !me.hand.includes(card)) return fail("bad_card");
  const s = draftOf(state);
  playerOf(s, id)!.hand = me.hand.map((c) => (c === card ? step.drawn : c));
  s.deck.push(card);
  shuffle(s.deck, ctx.rng);
  // Whoever had seen one of these cards can't be sure anymore, whether it changed or not.
  s.peeks = s.peeks.filter((k) => k.of !== id);
  s.events.push({ t: "swap", p: id });
  nextTurn(s, ctx);
  return ok(s);
}

/** Who the game is waiting for right now. */
export function waitingFor(state: ConchavoState): string[] {
  if (state.phase !== "playing") return [];
  const { step } = state;
  if (step.k === "action") return state.turn ? [state.turn] : [];
  return step.k === "react" || step.k === "block" ? step.waiting : [step.who];
}

/** The room was empty and the clock kept running: whoever comes back gets the step's time again. */
export const refreshClock = (state: ConchavoState, now: number): ConchavoState => (state.phase === "playing" ? { ...state, deadline: now + STEP_MS[state.step.k] } : state);

// ── What the clients see ───────────────────────────────────────────────────

export interface CardView {
  card: number;
  char: Char;
}

export interface ConchavoPlayerView {
  id: string;
  name: string;
  avatarUrl?: string | null;
  bot?: BotLevel;
  connected: boolean;
  coins: number;
  /** Allies face down. */
  allies: number;
  lost: Char[];
  /** Only once the match is over. */
  hand: Char[] | null;
}

export type StepView = { k: "action" } | { k: "react"; doubt: boolean; waiting: string[] } | { k: "block"; waiting: string[] } | { k: "lose"; who: string; why: LossReason } | { k: "ransom"; who: string } | { k: "swap"; who: string };

export interface ConchavoView {
  phase: ConchavoPhase;
  players: ConchavoPlayerView[];
  hostId: string | null;
  turn: string | null;
  step: StepView;
  stepNo: number;
  deadline: number;
  pending: Pending | null;
  deckCount: number;
  /** MY allies (empty for whoever is only watching). */
  hand: CardView[];
  /** The card my blessing drew. */
  drawn: CardView | null;
  actions: ActionOption[];
  canDoubt: boolean;
  blockWith: readonly Char[];
  /** Cards I saw with the Fofoqueira and that still have to be there. */
  peeks: { of: string; char: Char }[];
  events: ConchavoEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
}

const cardView = (card: number): CardView => ({ card, char: charOf(card) });

/** The view of `viewerId` (null = someone just watching). */
export function toView(state: ConchavoState, viewerId: string | null): ConchavoView {
  const me = viewerId === null ? undefined : playerOf(state, viewerId);
  const { step } = state;
  const over = state.phase === "game_over";
  return {
    phase: state.phase,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatarUrl: p.avatarUrl,
      bot: p.bot,
      connected: p.connected,
      coins: p.coins,
      allies: p.hand.length,
      lost: p.lost.map(charOf),
      hand: over ? p.hand.map(charOf) : null,
    })),
    hostId: state.hostId,
    turn: state.turn,
    step:
      step.k === "lose" ? { k: "lose", who: step.who, why: step.why }
      : step.k === "swap" ? { k: "swap", who: step.who }
      : step,
    stepNo: state.stepNo,
    deadline: state.deadline,
    pending: state.pending,
    deckCount: state.deck.length,
    hand: me ? me.hand.map(cardView) : [],
    drawn: me && step.k === "swap" && step.who === me.id ? cardView(step.drawn) : null,
    actions: me ? actionsFor(state, me.id) : [],
    canDoubt: !!me && canDoubt(state, me.id),
    blockWith: me ? blockersFor(state, me.id) : [],
    peeks: me ? state.peeks.filter((k) => k.by === me.id).map((k) => ({ of: k.of, char: charOf(k.card) })) : [],
    events: state.events.map((e) => (e.t === "peek" && (!me || (me.id !== e.p && me.id !== e.target)) ? { ...e, char: null } : e)),
    eventSeq: state.eventSeq,
    winnerId: state.winnerId,
    standings: state.standings,
    gameNumber: state.gameNumber,
  };
}
