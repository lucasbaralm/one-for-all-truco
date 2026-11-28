// Monopoly / Banco Imobiliário rules as pure functions over a MonoState, the same mold as
// Uno and Ludo: the room server (party/monopoly.ts) is the authority and runs this code; the client only
// draws what it receives. ONE engine serves both editions (see editions/): what changes (board,
// cards, money, auction) comes from the edition data.
//
// Rules (those of the board game):
//  • Everyone starts with the edition's money on the start square. Roll 2 dice and move the sum.
//    Passing (or landing on) start pays the salary.
//  • Free square (street, railroad/utility): buy it for the price. Declined? In Monopoly it goes to auction
//    among everyone; in Banco Imobiliário the property just stays free.
//  • Owned square: pay the rent. A street with the whole color group and no houses pays double;
//    with 1 to 4 houses or a hotel it pays the table. Mortgaged pays nothing. Railroads/utilities charge
//    by how many the owner has; utilities, by the dice.
//  • Building: only with the whole color group (none mortgaged), ONE house at a time and always
//    evenly within the group; 4 houses become a hotel. The bank has 32 houses and 12 hotels.
//  • Mortgage: half the price, no houses in the group; lifting it costs the value + 10%.
//  • Cards (Chance / Community Chest; in Banco Imobiliário, "Sorte ou Revés"), taxes, jail.
//  • Jail: go there via the "Vá para a Prisão" square, by card or by 3 doubles in a row. Leave by
//    paying bail, with the card, or by rolling doubles (3 tries; on the 3rd you pay and move).
//  • Rolled doubles? Roll again (the 3rd double in a row goes to jail).
//  • Trades: on your turn, offer another player money/properties/cards; they accept or not.
//  • Not enough money to pay? Sell houses / mortgage to raise it; if there is no way, declare bankruptcy
//    (everything goes to the creditor, or to the bank). The last one standing wins, or, with a round limit, whoever
//    has the most net worth when they run out.

import {
  Card,
  CardEffect,
  DeckId,
  Edition,
  EditionId,
  HOTELS_TOTAL,
  HOUSES_TOTAL,
  OwnableSquare,
  RentSet,
  SQUARE_COUNT,
  Square,
  getEdition,
  groupSquares,
  isOwnable,
  mortgageValue,
  unmortgageCost,
} from "./editions";

export type BotLevel = "easy" | "medium" | "hard";
export type MonoPhase = "lobby" | "playing" | "game_over";
/** What the game expects now: roll, decide the purchase, auction, debt, or free phase (build/trade/end). */
export type Step = "roll" | "buy" | "auction" | "debt" | "manage";

export const BOT_PREFIX = "bot:";
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
/** Match length options: 0 = until bankruptcy; otherwise a number of rounds (everyone played = 1 round). */
export const LIMIT_OPTIONS = [0, 20, 40] as const;
export const STATE_VERSION = 1;

type Rng = () => number;

export interface MonoStats {
  rentIn: number;
  rentOut: number;
  bought: number;
  built: number;
  jailed: number;
  trades: number;
  doubles: number;
}
export const emptyStats = (): MonoStats => ({ rentIn: 0, rentOut: 0, bought: 0, built: 0, jailed: 0, trades: 0, doubles: 0 });

export interface JailCard {
  deck: DeckId;
  idx: number;
}

export interface MonoPlayer {
  id: string;
  name: string;
  avatarUrl?: string | null;
  bot?: BotLevel;
  connected: boolean;
  cash: number;
  pos: number;
  /** null = free; otherwise how many times they have already tried to leave by rolling doubles (0, 1 or 2). */
  jail: number | null;
  jailCards: JailCard[];
  bankrupt: boolean;
}

export interface PropState {
  owner: string | null;
  /** 0 to 4 houses; 5 = hotel. */
  houses: number;
  mortgaged: boolean;
}

export type DebtReason = "rent" | "tax" | "card" | "bail" | "repairs";

export interface Debt {
  amount: number;
  /** Who receives: a player, "bank" or "each" (each of the other players, `per` for each). */
  to: string;
  reason: DebtReason;
  sq?: number;
  per?: number;
  /** After paying: ends the move ("finish") or moves what the dice said ("move", forced bail). */
  next: "finish" | "move";
}

export interface Auction {
  sq: number;
  bid: number;
  leader: string | null;
  /** Bid order (starting from whoever comes after the one who declined). */
  order: string[];
  passed: string[];
  /** Whose turn it is to bid. */
  bidder: string;
}

export interface Bundle {
  cash: number;
  props: number[];
  jailCards: number;
}
/** `from` hands over `give` and receives `take` from `to`. */
export interface Trade {
  from: string;
  to: string;
  give: Bundle;
  take: Bundle;
}

/** What happened in the last action: becomes a history line and an on-screen animation. */
export type MonoEvent =
  | { t: "roll"; p: string; d: [number, number] }
  | { t: "move"; p: string; from: number; to: number }
  | { t: "go"; p: string; amount: number }
  | { t: "buy"; p: string; sq: number; price: number }
  | { t: "rent"; p: string; to: string; sq: number; amount: number; dice?: number }
  | { t: "tax"; p: string; sq: number; amount: number }
  | { t: "bonus"; p: string; sq: number; amount: number }
  | { t: "card"; p: string; deck: DeckId; card: number }
  | { t: "cash"; p: string; amount: number }
  | { t: "each"; p: string; per: number; total: number }
  | { t: "repairs"; p: string; amount: number }
  | { t: "jail"; p: string; why: "square" | "card" | "doubles" }
  | { t: "bail"; p: string; how: "paid" | "card" | "doubles" | "forced" }
  | { t: "jail_fail"; p: string; tries: number }
  | { t: "auction"; sq: number }
  | { t: "bid"; p: string; amount: number }
  | { t: "auction_pass"; p: string }
  | { t: "sold"; sq: number; to: string | null; amount: number }
  | { t: "build"; p: string; sq: number; level: number; cost: number }
  | { t: "sell"; p: string; sq: number; level: number; amount: number }
  | { t: "mortgage"; p: string; sq: number; amount: number }
  | { t: "unmortgage"; p: string; sq: number; cost: number }
  | { t: "trade_offer"; from: string; to: string }
  | { t: "trade_done"; from: string; to: string }
  | { t: "trade_no"; from: string; to: string; cancelled: boolean }
  | { t: "debt"; p: string; amount: number; to: string }
  | { t: "bankrupt"; p: string; to: string }
  | { t: "turn"; p: string }
  /** last = one left; limit = rounds ran out; humans = only bots remain (nobody is watching the match play). */
  | { t: "end"; mode: "last" | "limit" | "humans" };

export interface Standing extends MonoStats {
  playerId: string;
  name: string;
  netWorth: number;
  cash: number;
  props: number;
  buildings: number;
  bankrupt: boolean;
}

export interface MonoState {
  version: number;
  edition: EditionId;
  phase: MonoPhase;
  settings: { limit: number };
  players: MonoPlayer[];
  hostId: string | null;
  /** One entry per board square; null on squares that cannot be owned. */
  props: (PropState | null)[];
  /** Card order of each deck (the next one is the first). Server secret. */
  decks: Record<DeckId, number[]>;
  /** Index (in players) of whoever is playing. */
  turn: number;
  step: Step;
  /** Current round (1 = everyone is still playing their first time). */
  round: number;
  dice: [number, number] | null;
  /** Doubles in a row this turn. */
  doubles: number;
  auction: Auction | null;
  trade: Trade | null;
  debt: Debt | null;
  events: MonoEvent[];
  /** Goes up with every action that changed the game: the screen uses it to know what is new. */
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  /** Bankrupt players, in the order they left. */
  eliminated: string[];
  /** Goes up with every match started. */
  gameNumber: number;
  stats: Record<string, MonoStats>;
}

/** What the pure queries read (edition, players, squares): both the server state and the client view work. */
export type BoardState = Pick<MonoState, "edition" | "players" | "props">;

export type Result = { ok: true; state: MonoState } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });

export const isBotId = (id: string) => id.startsWith(BOT_PREFIX);

export function createLobby(edition: EditionId): MonoState {
  return {
    version: STATE_VERSION,
    edition,
    phase: "lobby",
    settings: { limit: 0 },
    players: [],
    hostId: null,
    props: [],
    decks: { chance: [], chest: [] },
    turn: 0,
    step: "roll",
    round: 1,
    dice: null,
    doubles: 0,
    auction: null,
    trade: null,
    debt: null,
    events: [],
    eventSeq: 0,
    winnerId: null,
    standings: null,
    eliminated: [],
    gameNumber: 0,
    stats: {},
  };
}

// ── Utilities ──────────────────────────────────────────────────────────────

const clone = <T>(x: T): T => structuredClone(x);
export const edition = (s: Pick<MonoState, "edition">): Edition => getEdition(s.edition);
export const currentPlayer = (s: MonoState): MonoPlayer | undefined => s.players[s.turn];
export const playerById = (s: Pick<MonoState, "players">, id: string | null | undefined) => (id ? s.players.find((p) => p.id === id) : undefined);
export const alivePlayers = (s: MonoState) => s.players.filter((p) => !p.bankrupt);
const squareAt = (s: Pick<MonoState, "edition">, i: number): Square => edition(s).squares[i];

/** Name of a board square (cards use the deck name). */
export function squareName(s: Pick<MonoState, "edition">, i: number): string {
  const sq = getEdition(s.edition).squares[i];
  return sq.kind === "card" ? getEdition(s.edition).deckNames[sq.deck] : sq.name;
}

/** Positions of everything the person owns. */
export function ownedBy(s: BoardState, id: string): number[] {
  const out: number[] = [];
  s.props.forEach((p, i) => {
    if (p?.owner === id) out.push(i);
  });
  return out;
}

/** Owner of all streets in the group? */
export function ownsGroup(s: BoardState, id: string, group: string): boolean {
  return groupSquares(edition(s), group).every((i) => s.props[i]?.owner === id);
}

export function countOwnedKind(s: BoardState, id: string, kind: RentSet): number {
  let n = 0;
  edition(s).squares.forEach((sq, i) => {
    if (sq.kind === kind && s.props[i]?.owner === id) n++;
  });
  return n;
}

/** Houses and hotels still left in the bank. */
export function supply(s: BoardState): { houses: number; hotels: number } {
  let houses = 0;
  let hotels = 0;
  for (const p of s.props) {
    if (!p) continue;
    if (p.houses === 5) hotels++;
    else houses += p.houses;
  }
  return { houses: HOUSES_TOTAL - houses, hotels: HOTELS_TOTAL - hotels };
}

/** How much the person is worth (money + properties + buildings). */
/** Accepts the state or the view (what the screen receives): only reads edition, players and squares. */
export function netWorth(s: BoardState, id: string): number {
  const p = playerById(s, id);
  if (!p || p.bankrupt) return 0;
  const ed = edition(s);
  let total = p.cash;
  s.props.forEach((pr, i) => {
    if (pr?.owner !== id) return;
    const sq = ed.squares[i];
    if (!isOwnable(sq)) return;
    total += pr.mortgaged ? mortgageValue(sq) : sq.price;
    if (sq.kind === "street") total += pr.houses * sq.houseCost;
  });
  return total;
}

/** Square position the client sent: an integer inside the board (never trust what comes from the network). */
const validSquare = (i: unknown): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < SQUARE_COUNT;

export const diceTotal = (s: MonoState) => (s.dice ? s.dice[0] + s.dice[1] : 0);

const rollOne = (rng: Rng) => 1 + Math.floor(rng() * 6);

function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export interface RentOpts {
  /** Multiplier ("advance to the nearest" card: double). */
  mult?: number;
  /** Utility via card: 10 times the dice. */
  utilityTen?: boolean;
}

/** How much the owner receives from whoever lands on the square now (0 = free, own or mortgaged). */
export function rentOf(s: BoardState, idx: number, dice: number, opts: RentOpts = {}): number {
  const pr = s.props[idx];
  const sq = squareAt(s, idx);
  if (!pr || !pr.owner || pr.mortgaged || !isOwnable(sq)) return 0;
  const ed = edition(s);
  const mult = opts.mult ?? 1;
  switch (sq.kind) {
    case "street": {
      if (pr.houses > 0) return sq.rent[pr.houses];
      return sq.rent[0] * (ownsGroup(s, pr.owner, sq.group) ? 2 : 1);
    }
    case "railroad": {
      const n = countOwnedKind(s, pr.owner, "railroad");
      return (ed.railroadRent[n - 1] ?? 0) * mult;
    }
    case "company": {
      const n = countOwnedKind(s, pr.owner, "company");
      return (ed.companyRent[n - 1] ?? 0) * mult;
    }
    case "utility": {
      const n = countOwnedKind(s, pr.owner, "utility");
      const m = opts.utilityTen ? 10 : (ed.utilityMultiplier[n - 1] ?? 0);
      return m * dice;
    }
  }
}

// ── Lobby ──────────────────────────────────────────────────────────────────

function pickHost(players: MonoPlayer[], current: string | null): string | null {
  if (players.some((p) => p.id === current && !p.bot)) return current;
  return players.find((p) => !p.bot)?.id ?? null;
}

const newPlayer = (id: string, name: string, avatarUrl: string | null | undefined, bot?: BotLevel): MonoPlayer => ({
  id,
  name,
  avatarUrl: avatarUrl ?? null,
  bot,
  connected: true,
  cash: 0,
  pos: 0,
  jail: null,
  jailCards: [],
  bankrupt: false,
});

export function joinLobby(state: MonoState, who: { id: string; name: string; avatarUrl?: string | null }): Result {
  const existing = state.players.find((p) => p.id === who.id);
  if (existing) {
    // Reconnection (or refresh): only updates name/photo and marks as connected.
    return {
      ok: true,
      state: {
        ...state,
        players: state.players.map((p) => (p.id === who.id ? { ...p, name: who.name, avatarUrl: who.avatarUrl ?? null, connected: true } : p)),
        hostId: pickHost(state.players, state.hostId),
      },
    };
  }
  if (state.phase !== "lobby") return fail("game_in_progress");
  if (state.players.length >= MAX_PLAYERS) return fail("room_full");
  const players = [...state.players, newPlayer(who.id, who.name, who.avatarUrl)];
  return { ok: true, state: { ...state, players, hostId: pickHost(players, state.hostId) } };
}

export function setPlayerConnected(state: MonoState, id: string, connected: boolean): MonoState {
  if (!state.players.some((p) => p.id === id)) return state;
  return { ...state, players: state.players.map((p) => (p.id === id && !p.bot ? { ...p, connected } : p)) };
}

/** Removes from the lobby; in a running match it only marks as disconnected (a bot plays for them). */
export function removePlayer(state: MonoState, id: string): MonoState {
  if (state.phase !== "lobby") return setPlayerConnected(state, id, false);
  const players = state.players.filter((p) => p.id !== id);
  return { ...state, players, hostId: pickHost(players, state.hostId) };
}

const BOT_NAMES = ["Robô Zeca", "Robô Bia", "Robô Tião", "Robô Dani", "Robô Juca", "Robô Lia"];

export function addBot(state: MonoState, level: BotLevel): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.players.length >= MAX_PLAYERS) return fail("room_full");
  let n = 1;
  while (state.players.some((p) => p.id === `${BOT_PREFIX}${n}`)) n++;
  return { ok: true, state: { ...state, players: [...state.players, newPlayer(`${BOT_PREFIX}${n}`, BOT_NAMES[(n - 1) % BOT_NAMES.length], null, level)] } };
}

export function setBotLevel(state: MonoState, botId: string, level: BotLevel): Result {
  if (!state.players.some((p) => p.id === botId && p.bot)) return fail("not_a_bot");
  return { ok: true, state: { ...state, players: state.players.map((p) => (p.id === botId ? { ...p, bot: level } : p)) } };
}

export function setSettings(state: MonoState, settings: { limit: number }): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (!(LIMIT_OPTIONS as readonly number[]).includes(settings.limit)) return fail("bad_limit");
  return { ok: true, state: { ...state, settings: { ...state.settings, limit: settings.limit } } };
}

export function canStart(state: MonoState): boolean {
  return state.phase === "lobby" && state.players.length >= MIN_PLAYERS;
}

export function startGame(state: MonoState, rng: Rng = Math.random): Result {
  if (state.phase !== "lobby") return fail("not_in_lobby");
  if (state.players.length < MIN_PLAYERS) return fail("not_enough_players");
  const ed = edition(state);
  const players = state.players.map((p) => ({ ...p, cash: ed.startCash, pos: 0, jail: null, jailCards: [], bankrupt: false }));
  const stats: Record<string, MonoStats> = {};
  for (const p of players) stats[p.id] = emptyStats();
  const first = Math.floor(rng() * players.length);
  return {
    ok: true,
    state: {
      ...state,
      phase: "playing",
      players,
      props: ed.squares.map((sq) => (isOwnable(sq) ? { owner: null, houses: 0, mortgaged: false } : null)),
      decks: {
        chance: shuffled(ed.decks.chance.map((_, i) => i), rng),
        chest: shuffled(ed.decks.chest.map((_, i) => i), rng),
      },
      turn: first,
      step: "roll",
      round: 1,
      dice: null,
      doubles: 0,
      auction: null,
      trade: null,
      debt: null,
      events: [{ t: "turn", p: players[first].id }],
      eventSeq: state.eventSeq + 1,
      winnerId: null,
      standings: null,
      eliminated: [],
      gameNumber: state.gameNumber + 1,
      stats,
    },
  };
}

/** Back to the lobby after the match (rematch), keeping bots and whoever is still connected. */
export function returnToLobby(state: MonoState): MonoState {
  const players = state.players.filter((p) => p.bot || p.connected).map((p) => ({ ...p, cash: 0, pos: 0, jail: null, jailCards: [], bankrupt: false }));
  return {
    ...state,
    phase: "lobby",
    players,
    hostId: pickHost(players, state.hostId),
    props: [],
    decks: { chance: [], chest: [] },
    turn: 0,
    step: "roll",
    round: 1,
    dice: null,
    doubles: 0,
    auction: null,
    trade: null,
    debt: null,
    events: [],
    winnerId: null,
    standings: null,
    eliminated: [],
  };
}

// ── Internal mechanics (works on a mutable copy of the state) ──────────────

/** Opens a copy to mutate; the public functions return `commit(s)`. */
function begin(state: MonoState): MonoState {
  const s = clone(state);
  s.events = [];
  return s;
}
function commit(s: MonoState): Result {
  s.eventSeq += 1;
  return { ok: true, state: s };
}

const cur = (s: MonoState) => s.players[s.turn];
const stat = (s: MonoState, id: string) => (s.stats[id] ??= emptyStats());

/** The person's move ended: rolled doubles (and is free) rolls again; otherwise free phase. */
function finish(s: MonoState) {
  const p = cur(s);
  s.debt = null;
  s.step = s.doubles > 0 && p.jail === null && !p.bankrupt ? "roll" : "manage";
}

function giveSalary(s: MonoState, p: MonoPlayer) {
  const amount = edition(s).salary;
  p.cash += amount;
  s.events.push({ t: "go", p: p.id, amount });
}

/** Moves `steps` squares forward (passing start pays the salary). */
function advanceBy(s: MonoState, p: MonoPlayer, steps: number) {
  const from = p.pos;
  const raw = from + steps;
  p.pos = raw % SQUARE_COUNT;
  s.events.push({ t: "move", p: p.id, from, to: p.pos });
  if (raw >= SQUARE_COUNT) giveSalary(s, p);
}

/** Goes straight to square `target` (collects the salary if `collect` and crossing start). */
function jumpTo(s: MonoState, p: MonoPlayer, target: number, collect: boolean) {
  const from = p.pos;
  p.pos = target;
  s.events.push({ t: "move", p: p.id, from, to: target });
  if (collect && target < from) giveSalary(s, p);
}

function sendToJail(s: MonoState, p: MonoPlayer, why: "square" | "card" | "doubles") {
  const from = p.pos;
  p.pos = edition(s).jailIndex;
  p.jail = 0;
  s.doubles = 0;
  stat(s, p.id).jailed += 1;
  if (from !== p.pos) s.events.push({ t: "move", p: p.id, from, to: p.pos });
  s.events.push({ t: "jail", p: p.id, why });
}

interface LandCtx {
  /** Sum of the dice (rent of the utilities). */
  total: number;
  mult?: number;
  utilityTen?: boolean;
  /** Utility via card: the dice are rolled again. */
  reroll?: boolean;
}

/** Applies whatever the square where `cur` stands dictates. */
function landOn(s: MonoState, rng: Rng, ctx: LandCtx): void {
  const p = cur(s);
  const sq = squareAt(s, p.pos);
  switch (sq.kind) {
    case "street":
    case "railroad":
    case "utility":
    case "company": {
      const pr = s.props[p.pos]!;
      if (pr.owner === null) {
        s.step = "buy";
        return;
      }
      if (pr.owner === p.id || pr.mortgaged) return finish(s);
      let total = ctx.total;
      let dice: number | undefined;
      if (ctx.reroll && sq.kind === "utility") {
        total = rollOne(rng) + rollOne(rng);
        dice = total;
      }
      const rent = rentOf(s, p.pos, total, { mult: ctx.mult, utilityTen: ctx.utilityTen });
      return charge(s, rng, p, rent, pr.owner, "rent", { sq: p.pos, dice });
    }
    case "card":
      return drawCard(s, rng, sq.deck, ctx);
    case "tax":
      return charge(s, rng, p, sq.amount, "bank", "tax", { sq: p.pos });
    case "bonus":
      p.cash += sq.amount;
      s.events.push({ t: "bonus", p: p.id, sq: p.pos, amount: sq.amount });
      return finish(s);
    case "gotojail":
      sendToJail(s, p, "square");
      return finish(s);
    default:
      return finish(s);
  }
}

interface ChargeOpts {
  sq?: number;
  per?: number;
  dice?: number;
  next?: "finish" | "move";
}

/** Charges `amount` from `payer`: pays right away if they have it; otherwise opens a debt (sell/mortgage or go bankrupt). */
function charge(s: MonoState, rng: Rng, payer: MonoPlayer, amount: number, to: string, reason: DebtReason, opts: ChargeOpts = {}) {
  const next = opts.next ?? "finish";
  if (amount <= 0) return proceed(s, rng, next);
  if (payer.cash >= amount) {
    settle(s, payer, { amount, to, reason, sq: opts.sq, per: opts.per, next }, opts.dice);
    return proceed(s, rng, next);
  }
  s.debt = { amount, to, reason, sq: opts.sq, per: opts.per, next };
  s.step = "debt";
  s.events.push({ t: "debt", p: payer.id, amount, to });
}

/** Transfers the money of a debt (already checked that there is enough balance). */
function settle(s: MonoState, payer: MonoPlayer, d: Debt, dice?: number) {
  payer.cash -= d.amount;
  if (d.to === "each") {
    const others = alivePlayers(s).filter((q) => q.id !== payer.id);
    for (const q of others) q.cash += d.per ?? 0;
    // If someone left the game while the debt was waiting, what was not distributed goes back to the payer.
    const given = (d.per ?? 0) * others.length;
    payer.cash += d.amount - given;
    s.events.push({ t: "each", p: payer.id, per: -(d.per ?? 0), total: given });
  } else if (d.to !== "bank") {
    const owner = playerById(s, d.to);
    if (owner) owner.cash += d.amount;
    if (d.reason === "rent") {
      stat(s, payer.id).rentOut += d.amount;
      stat(s, d.to).rentIn += d.amount;
      s.events.push({ t: "rent", p: payer.id, to: d.to, sq: d.sq ?? payer.pos, amount: d.amount, dice });
    }
  } else if (d.reason === "tax") {
    s.events.push({ t: "tax", p: payer.id, sq: d.sq ?? payer.pos, amount: d.amount });
  } else if (d.reason === "repairs") {
    s.events.push({ t: "repairs", p: payer.id, amount: d.amount });
  } else if (d.reason === "card") {
    s.events.push({ t: "cash", p: payer.id, amount: -d.amount });
  }
  if (d.reason === "bail") {
    payer.jail = null;
    s.events.push({ t: "bail", p: payer.id, how: d.next === "move" ? "forced" : "paid" });
  }
}

/** What comes after a resolved charge. */
function proceed(s: MonoState, rng: Rng, next: "finish" | "move") {
  s.debt = null;
  if (next === "move") {
    const p = cur(s);
    advanceBy(s, p, diceTotal(s));
    landOn(s, rng, { total: diceTotal(s) });
  } else finish(s);
}

/** Draws a card from the deck and applies it. */
function drawCard(s: MonoState, rng: Rng, deck: DeckId, ctx: LandCtx): void {
  const p = cur(s);
  const ed = edition(s);
  const order = s.decks[deck];
  const idx = order.shift()!;
  const card: Card = ed.decks[deck][idx];
  s.events.push({ t: "card", p: p.id, deck, card: idx });
  const fx: CardEffect = card.fx;
  if (fx.t === "jail_free") p.jailCards.push({ deck, idx });
  else order.push(idx);

  switch (fx.t) {
    case "jail_free":
      return finish(s);
    case "advance":
      jumpTo(s, p, fx.to, true);
      return landOn(s, rng, { total: ctx.total });
    case "nearest": {
      let i = p.pos;
      do {
        i = (i + 1) % SQUARE_COUNT;
      } while (ed.squares[i].kind !== fx.kind);
      jumpTo(s, p, i, true);
      if (fx.kind === "utility") return landOn(s, rng, { total: ctx.total, utilityTen: true, reroll: true });
      return landOn(s, rng, { total: ctx.total, mult: 2 });
    }
    case "gain":
      p.cash += fx.amount;
      s.events.push({ t: "cash", p: p.id, amount: fx.amount });
      return finish(s);
    case "pay":
      return charge(s, rng, p, fx.amount, "bank", "card");
    case "gain_each": {
      let total = 0;
      for (const q of alivePlayers(s)) {
        if (q.id === p.id) continue;
        const pay = Math.min(q.cash, fx.amount);
        q.cash -= pay;
        total += pay;
      }
      p.cash += total;
      s.events.push({ t: "each", p: p.id, per: fx.amount, total });
      return finish(s);
    }
    case "pay_each": {
      const others = alivePlayers(s).length - 1;
      return charge(s, rng, p, fx.amount * others, "each", "card", { per: fx.amount });
    }
    case "back": {
      const from = p.pos;
      p.pos = (p.pos - fx.n + SQUARE_COUNT) % SQUARE_COUNT;
      s.events.push({ t: "move", p: p.id, from, to: p.pos });
      return landOn(s, rng, { total: ctx.total });
    }
    case "jail":
      sendToJail(s, p, "card");
      return finish(s);
    case "repairs": {
      let houses = 0;
      let hotels = 0;
      for (const i of ownedBy(s, p.id)) {
        const h = s.props[i]!.houses;
        if (h === 5) hotels++;
        else houses += h;
      }
      return charge(s, rng, p, houses * fx.house + hotels * fx.hotel, "bank", "repairs");
    }
  }
}

// ── Auction ────────────────────────────────────────────────────────────────

const canBidMore = (s: MonoState, a: Auction, id: string) => {
  const p = playerById(s, id);
  return !!p && !p.bankrupt && !a.passed.includes(id) && p.cash > a.bid;
};

/** Passes the bidding turn to the next who still can; nobody else can = closes the auction. */
function advanceBidder(s: MonoState, afterId: string | null) {
  const a = s.auction!;
  const n = a.order.length;
  const start = afterId === null ? 0 : (a.order.indexOf(afterId) + 1) % n;
  for (let k = 0; k < n; k++) {
    const id = a.order[(start + k) % n];
    if (id !== a.leader && canBidMore(s, a, id)) {
      a.bidder = id;
      return;
    }
  }
  endAuction(s);
}

function endAuction(s: MonoState) {
  const a = s.auction!;
  const winner = a.leader ? playerById(s, a.leader) : undefined;
  if (winner) {
    winner.cash -= a.bid;
    s.props[a.sq]!.owner = winner.id;
    stat(s, winner.id).bought += 1;
  }
  s.events.push({ t: "sold", sq: a.sq, to: winner?.id ?? null, amount: winner ? a.bid : 0 });
  s.auction = null;
  finish(s);
}

function startAuction(s: MonoState) {
  const p = cur(s);
  const sq = p.pos;
  // All the living, starting from whoever comes after the one who declined (who bids last).
  const order: string[] = [];
  for (let k = 1; k <= s.players.length; k++) {
    const q = s.players[(s.turn + k) % s.players.length];
    if (!q.bankrupt) order.push(q.id);
  }
  s.auction = { sq, bid: 0, leader: null, order, passed: [], bidder: order[0] };
  s.step = "auction";
  s.events.push({ t: "auction", sq });
  advanceBidder(s, null);
}

// ── Turn, bankruptcy, end ──────────────────────────────────────────────────

function advanceTurn(s: MonoState) {
  const n = s.players.length;
  let i = s.turn;
  do {
    i = (i + 1) % n;
  } while (s.players[i].bankrupt);
  if (i <= s.turn) s.round += 1;
  s.turn = i;
  s.step = "roll";
  s.doubles = 0;
  s.debt = null;
  s.auction = null;
  s.trade = null;
  s.events.push({ t: "turn", p: s.players[i].id });
  if (s.settings.limit > 0 && s.round > s.settings.limit) finishGame(s, "limit");
}

function standingOf(s: MonoState, p: MonoPlayer): Standing {
  let props = 0;
  let buildings = 0;
  s.props.forEach((pr) => {
    if (pr?.owner === p.id) {
      props++;
      buildings += pr.houses;
    }
  });
  return { ...(s.stats[p.id] ?? emptyStats()), playerId: p.id, name: p.name, netWorth: netWorth(s, p.id), cash: p.bankrupt ? 0 : p.cash, props, buildings, bankrupt: p.bankrupt };
}

function finishGame(s: MonoState, mode: "last" | "limit" | "humans") {
  const alive = alivePlayers(s).sort((a, b) => netWorth(s, b.id) - netWorth(s, a.id) || b.cash - a.cash);
  const out = [...s.eliminated].reverse().map((id) => playerById(s, id)!);
  const order = [...alive, ...out];
  s.standings = order.map((p) => standingOf(s, p));
  s.winnerId = order[0]?.id ?? null;
  s.phase = "game_over";
  s.step = "manage";
  s.auction = null;
  s.trade = null;
  s.debt = null;
  s.events.push({ t: "end", mode });
}

/** Removes the person from the game: everything they have goes to the creditor (or to the bank). */
function eliminate(s: MonoState, id: string, creditorId: string) {
  const p = playerById(s, id)!;
  const ed = edition(s);
  const creditor = creditorId !== "bank" ? playerById(s, creditorId) : undefined;

  // Buildings are sold back to the bank for half the price (the money goes into what goes to the creditor).
  s.props.forEach((pr, i) => {
    if (pr?.owner !== id || pr.houses === 0) return;
    const sq = ed.squares[i];
    if (sq.kind === "street") p.cash += Math.floor((pr.houses * sq.houseCost) / 2);
    pr.houses = 0;
  });
  if (creditor) {
    creditor.cash += p.cash;
    s.props.forEach((pr) => {
      if (pr?.owner === id) pr.owner = creditor.id;
    });
    creditor.jailCards.push(...p.jailCards);
  } else {
    s.props.forEach((pr) => {
      if (pr?.owner === id) {
        pr.owner = null;
        pr.mortgaged = false;
      }
    });
    for (const c of p.jailCards) s.decks[c.deck].push(c.idx);
  }
  p.cash = 0;
  p.jailCards = [];
  p.bankrupt = true;
  s.eliminated.push(id);
  s.events.push({ t: "bankrupt", p: id, to: creditor ? creditor.id : "bank" });

  if (alivePlayers(s).length <= 1) {
    finishGame(s, "last");
    return;
  }
  // It was their turn: passes to the next person (this also ends any auction, trade and debt that were open).
  if (cur(s).id === id) {
    advanceTurn(s);
    return;
  }

  // It was not their turn: only removes them from what was going on and involved them.
  if (s.trade && (s.trade.from === id || s.trade.to === id)) s.trade = null;
  if (s.auction) {
    const a = s.auction;
    const wasBidder = a.bidder === id;
    a.order = a.order.filter((x) => x !== id);
    a.passed = a.passed.filter((x) => x !== id);
    if (a.leader === id) {
      a.leader = null;
      a.bid = 0;
    }
    if (a.order.length === 0) {
      s.auction = null;
      finish(s);
    } else if (wasBidder) {
      advanceBidder(s, null);
    }
  }
}

// ── Guards ─────────────────────────────────────────────────────────────────

function turnGuard(s: MonoState, actor: string, steps: Step[]): string | null {
  if (s.phase !== "playing") return "not_playing";
  if (cur(s).id !== actor) return "not_your_turn";
  if (s.trade) return "trade_pending";
  if (!steps.includes(s.step)) return "wrong_step";
  return null;
}

// ── Actions of the current player ──────────────────────────────────────────

export function roll(state: MonoState, actor: string, rng: Rng = Math.random): Result {
  const err = turnGuard(state, actor, ["roll"]);
  if (err) return fail(err);
  const s = begin(state);
  const p = cur(s);
  const d: [number, number] = [rollOne(rng), rollOne(rng)];
  const total = d[0] + d[1];
  const isDouble = d[0] === d[1];
  s.dice = d;
  s.events.push({ t: "roll", p: p.id, d });
  if (isDouble) stat(s, p.id).doubles += 1;

  if (p.jail !== null) {
    if (isDouble) {
      p.jail = null;
      s.doubles = 0;
      s.events.push({ t: "bail", p: p.id, how: "doubles" });
      advanceBy(s, p, total);
      landOn(s, rng, { total });
    } else {
      p.jail += 1;
      if (p.jail >= 3) {
        // Third try without doubles: pays bail and moves what they rolled.
        charge(s, rng, p, edition(s).bail, "bank", "bail", { next: "move" });
      } else {
        s.events.push({ t: "jail_fail", p: p.id, tries: p.jail });
        s.step = "manage";
      }
    }
    return commit(s);
  }

  s.doubles = isDouble ? s.doubles + 1 : 0;
  if (s.doubles >= 3) {
    sendToJail(s, p, "doubles");
    s.step = "manage";
    return commit(s);
  }
  advanceBy(s, p, total);
  landOn(s, rng, { total });
  return commit(s);
}

export function payBail(state: MonoState, actor: string): Result {
  const err = turnGuard(state, actor, ["roll"]);
  if (err) return fail(err);
  const p = cur(state);
  if (p.jail === null) return fail("not_in_jail");
  const bail = edition(state).bail;
  if (p.cash < bail) return fail("not_enough_cash");
  const s = begin(state);
  const q = cur(s);
  q.cash -= bail;
  q.jail = null;
  s.events.push({ t: "bail", p: q.id, how: "paid" });
  return commit(s);
}

export function spendJailCard(state: MonoState, actor: string): Result {
  const err = turnGuard(state, actor, ["roll"]);
  if (err) return fail(err);
  const p = cur(state);
  if (p.jail === null) return fail("not_in_jail");
  if (p.jailCards.length === 0) return fail("no_jail_card");
  const s = begin(state);
  const q = cur(s);
  const card = q.jailCards.shift()!;
  s.decks[card.deck].push(card.idx);
  q.jail = null;
  s.events.push({ t: "bail", p: q.id, how: "card" });
  return commit(s);
}

export function buyProperty(state: MonoState, actor: string): Result {
  const err = turnGuard(state, actor, ["buy"]);
  if (err) return fail(err);
  const p = cur(state);
  const sq = squareAt(state, p.pos);
  if (!isOwnable(sq)) return fail("not_for_sale");
  if (p.cash < sq.price) return fail("not_enough_cash");
  const s = begin(state);
  const q = cur(s);
  q.cash -= sq.price;
  s.props[q.pos]!.owner = q.id;
  stat(s, q.id).bought += 1;
  s.events.push({ t: "buy", p: q.id, sq: q.pos, price: sq.price });
  finish(s);
  return commit(s);
}

/** Declined the purchase: auction (Monopoly) or the property just stays free (Banco Imobiliário). */
export function declineProperty(state: MonoState, actor: string): Result {
  const err = turnGuard(state, actor, ["buy"]);
  if (err) return fail(err);
  const s = begin(state);
  if (edition(s).auction) startAuction(s);
  else finish(s);
  return commit(s);
}

export function endTurn(state: MonoState, actor: string): Result {
  const err = turnGuard(state, actor, ["manage"]);
  if (err) return fail(err);
  const s = begin(state);
  advanceTurn(s);
  return commit(s);
}

// ── Auction: bids ──────────────────────────────────────────────────────────

function auctionGuard(s: MonoState, actor: string): string | null {
  if (s.phase !== "playing" || s.step !== "auction" || !s.auction) return "no_auction";
  if (s.auction.bidder !== actor) return "not_your_turn";
  return null;
}

export function placeBid(state: MonoState, actor: string, amount: number): Result {
  const err = auctionGuard(state, actor);
  if (err) return fail(err);
  const a = state.auction!;
  const p = playerById(state, actor)!;
  if (!Number.isInteger(amount) || amount <= a.bid) return fail("bid_too_low");
  if (amount > p.cash) return fail("not_enough_cash");
  const s = begin(state);
  s.auction!.bid = amount;
  s.auction!.leader = actor;
  s.events.push({ t: "bid", p: actor, amount });
  advanceBidder(s, actor);
  return commit(s);
}

export function passBid(state: MonoState, actor: string): Result {
  const err = auctionGuard(state, actor);
  if (err) return fail(err);
  const s = begin(state);
  s.auction!.passed.push(actor);
  s.events.push({ t: "auction_pass", p: actor });
  advanceBidder(s, actor);
  return commit(s);
}

// ── Build, mortgage ────────────────────────────────────────────────────────

const groupHouses = (s: BoardState, group: string) => groupSquares(edition(s), group).map((i) => s.props[i]!.houses);

/** Why `id` can NOT build on `idx` now (null = can). */
export function buildError(s: BoardState, id: string, idx: number): string | null {
  const sq = squareAt(s, idx);
  const pr = s.props[idx];
  const me = playerById(s, id);
  if (!me || sq.kind !== "street" || !pr || pr.owner !== id) return "not_yours";
  if (!ownsGroup(s, id, sq.group)) return "need_group";
  if (groupSquares(edition(s), sq.group).some((i) => s.props[i]!.mortgaged)) return "mortgaged_in_group";
  if (pr.houses >= 5) return "max_built";
  if (pr.houses > Math.min(...groupHouses(s, sq.group))) return "build_evenly";
  if (me.cash < sq.houseCost) return "not_enough_cash";
  const sup = supply(s);
  if (pr.houses === 4 ? sup.hotels <= 0 : sup.houses <= 0) return "no_supply";
  return null;
}

export function sellError(s: BoardState, id: string, idx: number): string | null {
  const sq = squareAt(s, idx);
  const pr = s.props[idx];
  if (sq.kind !== "street" || !pr || pr.owner !== id) return "not_yours";
  if (pr.houses === 0) return "nothing_to_sell";
  if (pr.houses < Math.max(...groupHouses(s, sq.group))) return "sell_evenly";
  // Hotel goes back to 4 houses: the bank needs to have the houses.
  if (pr.houses === 5 && supply(s).houses < 4) return "no_supply";
  return null;
}

export function mortgageError(s: BoardState, id: string, idx: number): string | null {
  const sq = squareAt(s, idx);
  const pr = s.props[idx];
  if (!isOwnable(sq) || !pr || pr.owner !== id) return "not_yours";
  if (pr.mortgaged) return "already_mortgaged";
  if (sq.kind === "street" && groupHouses(s, sq.group).some((h) => h > 0)) return "sell_buildings_first";
  return null;
}

export function unmortgageError(s: BoardState, id: string, idx: number): string | null {
  const sq = squareAt(s, idx);
  const pr = s.props[idx];
  const me = playerById(s, id);
  if (!me || !isOwnable(sq) || !pr || pr.owner !== id) return "not_yours";
  if (!pr.mortgaged) return "not_mortgaged";
  if (me.cash < unmortgageCost(sq)) return "not_enough_cash";
  return null;
}

export function build(state: MonoState, actor: string, idx: number): Result {
  const err = turnGuard(state, actor, ["roll", "manage"]) ?? (validSquare(idx) ? buildError(state, actor, idx) : "bad_square");
  if (err) return fail(err);
  const s = begin(state);
  const sq = squareAt(s, idx) as Extract<Square, { kind: "street" }>;
  const pr = s.props[idx]!;
  playerById(s, actor)!.cash -= sq.houseCost;
  pr.houses += 1;
  stat(s, actor).built += 1;
  s.events.push({ t: "build", p: actor, sq: idx, level: pr.houses, cost: sq.houseCost });
  return commit(s);
}

export function sellBuilding(state: MonoState, actor: string, idx: number): Result {
  const err = turnGuard(state, actor, ["roll", "manage", "buy", "debt"]) ?? (validSquare(idx) ? sellError(state, actor, idx) : "bad_square");
  if (err) return fail(err);
  const s = begin(state);
  const sq = squareAt(s, idx) as Extract<Square, { kind: "street" }>;
  const pr = s.props[idx]!;
  const amount = Math.floor(sq.houseCost / 2);
  playerById(s, actor)!.cash += amount;
  pr.houses -= 1;
  s.events.push({ t: "sell", p: actor, sq: idx, level: pr.houses, amount });
  return commit(s);
}

export function mortgage(state: MonoState, actor: string, idx: number): Result {
  const err = turnGuard(state, actor, ["roll", "manage", "buy", "debt"]) ?? (validSquare(idx) ? mortgageError(state, actor, idx) : "bad_square");
  if (err) return fail(err);
  const s = begin(state);
  const sq = squareAt(s, idx) as OwnableSquare;
  const amount = mortgageValue(sq);
  playerById(s, actor)!.cash += amount;
  s.props[idx]!.mortgaged = true;
  s.events.push({ t: "mortgage", p: actor, sq: idx, amount });
  return commit(s);
}

export function unmortgage(state: MonoState, actor: string, idx: number): Result {
  const err = turnGuard(state, actor, ["roll", "manage"]) ?? (validSquare(idx) ? unmortgageError(state, actor, idx) : "bad_square");
  if (err) return fail(err);
  const s = begin(state);
  const sq = squareAt(s, idx) as OwnableSquare;
  const cost = unmortgageCost(sq);
  playerById(s, actor)!.cash -= cost;
  s.props[idx]!.mortgaged = false;
  s.events.push({ t: "unmortgage", p: actor, sq: idx, cost });
  return commit(s);
}

// ── Debt and bankruptcy ────────────────────────────────────────────────────

export function payDebt(state: MonoState, actor: string, rng: Rng = Math.random): Result {
  const err = turnGuard(state, actor, ["debt"]);
  if (err) return fail(err);
  const d = state.debt!;
  if (cur(state).cash < d.amount) return fail("not_enough_cash");
  const s = begin(state);
  const p = cur(s);
  settle(s, p, d);
  proceed(s, rng, d.next);
  return commit(s);
}

/** No way to pay: everything goes to the creditor (or to the bank) and the person leaves the game. */
export function declareBankruptcy(state: MonoState, actor: string): Result {
  const err = turnGuard(state, actor, ["debt"]);
  if (err) return fail(err);
  const s = begin(state);
  const d = s.debt!;
  eliminate(s, actor, d.to === "each" ? "bank" : d.to);
  return commit(s);
}

/**
 * Every human who sat down has already gone bankrupt (or quit) and only bots remain: nobody is playing anymore, so the match ends right away,
 * by net worth, instead of the bots running for an endless spectator (they do not propose trades, so they rarely complete groups).
 * null = nothing to do.
 */
export function closeIfNoHumans(state: MonoState): MonoState | null {
  if (state.phase !== "playing") return null;
  const sat = state.players.some((p) => !p.bot);
  if (!sat || state.players.some((p) => !p.bot && !p.bankrupt)) return null;
  const s = begin(state);
  finishGame(s, "humans");
  s.eventSeq += 1;
  return s;
}

/** Quit (the person themselves, at any time) or being removed by the host: loses everything to the bank. */
export function forfeit(state: MonoState, id: string): Result {
  if (state.phase !== "playing") return fail("not_playing");
  const p = playerById(state, id);
  if (!p || p.bankrupt) return fail("not_in_game");
  const s = begin(state);
  eliminate(s, id, "bank");
  return commit(s);
}

// ── Trades ─────────────────────────────────────────────────────────────────

const emptyBundle = (): Bundle => ({ cash: 0, props: [], jailCards: 0 });
const bundleEmpty = (b: Bundle) => b.cash === 0 && b.props.length === 0 && b.jailCards === 0;

function bundleError(s: MonoState, owner: string, b: Bundle): string | null {
  const p = playerById(s, owner);
  if (!p || p.bankrupt) return "bad_trade";
  if (!Number.isInteger(b.cash) || b.cash < 0 || !Number.isInteger(b.jailCards) || b.jailCards < 0) return "bad_trade";
  if (b.cash > p.cash) return "not_enough_cash";
  if (b.jailCards > p.jailCards.length) return "bad_trade";
  if (new Set(b.props).size !== b.props.length) return "bad_trade";
  for (const i of b.props) {
    const sq = Number.isInteger(i) ? edition(s).squares[i] : undefined;
    const pr = Number.isInteger(i) ? s.props[i] : undefined;
    if (!sq || !isOwnable(sq) || !pr || pr.owner !== owner) return "bad_trade";
    // Buildings must be sold first: no houses changing owners.
    if (sq.kind === "street" && groupHouses(s, sq.group).some((h) => h > 0)) return "sell_buildings_first";
  }
  return null;
}

export function tradeError(s: MonoState, t: Trade): string | null {
  if (t.from === t.to) return "bad_trade";
  if (bundleEmpty(t.give) && bundleEmpty(t.take)) return "empty_trade";
  return bundleError(s, t.from, t.give) ?? bundleError(s, t.to, t.take);
}

const cleanBundle = (b: Partial<Bundle> | undefined): Bundle => ({
  cash: Math.trunc(Number(b?.cash) || 0),
  props: Array.isArray(b?.props) ? b!.props!.map(Number) : [],
  jailCards: Math.trunc(Number(b?.jailCards) || 0),
});

export function proposeTrade(state: MonoState, actor: string, offer: { to: string; give?: Partial<Bundle>; take?: Partial<Bundle> }): Result {
  const err = turnGuard(state, actor, ["roll", "manage"]);
  if (err) return fail(err);
  const other = playerById(state, offer.to);
  if (!other || other.bankrupt || other.id === actor) return fail("bad_trade");
  const trade: Trade = { from: actor, to: offer.to, give: cleanBundle(offer.give), take: cleanBundle(offer.take) };
  const bad = tradeError(state, trade);
  if (bad) return fail(bad);
  const s = begin(state);
  s.trade = trade;
  s.events.push({ t: "trade_offer", from: actor, to: offer.to });
  return commit(s);
}

function moveBundle(s: MonoState, from: MonoPlayer, to: MonoPlayer, b: Bundle) {
  from.cash -= b.cash;
  to.cash += b.cash;
  for (const i of b.props) s.props[i]!.owner = to.id;
  to.jailCards.push(...from.jailCards.splice(0, b.jailCards));
}

export function acceptTrade(state: MonoState, actor: string): Result {
  if (state.phase !== "playing" || !state.trade) return fail("no_trade");
  if (state.trade.to !== actor) return fail("not_your_turn");
  const t = state.trade;
  const bad = tradeError(state, t);
  if (bad) {
    // The offer is no longer valid (money spent, property with a house...): it drops.
    const s = begin(state);
    s.trade = null;
    s.events.push({ t: "trade_no", from: t.from, to: t.to, cancelled: true });
    return commit(s);
  }
  const s = begin(state);
  const a = playerById(s, t.from)!;
  const b = playerById(s, t.to)!;
  moveBundle(s, a, b, t.give);
  moveBundle(s, b, a, t.take);
  s.trade = null;
  stat(s, a.id).trades += 1;
  stat(s, b.id).trades += 1;
  s.events.push({ t: "trade_done", from: t.from, to: t.to });
  return commit(s);
}

export function declineTrade(state: MonoState, actor: string): Result {
  if (state.phase !== "playing" || !state.trade) return fail("no_trade");
  if (state.trade.to !== actor) return fail("not_your_turn");
  const s = begin(state);
  s.events.push({ t: "trade_no", from: s.trade!.from, to: s.trade!.to, cancelled: false });
  s.trade = null;
  return commit(s);
}

export function cancelTrade(state: MonoState, actor: string): Result {
  if (state.phase !== "playing" || !state.trade) return fail("no_trade");
  if (state.trade.from !== actor) return fail("not_your_turn");
  const s = begin(state);
  s.events.push({ t: "trade_no", from: s.trade!.from, to: s.trade!.to, cancelled: true });
  s.trade = null;
  return commit(s);
}

export { emptyBundle };

// ── What each person can do now (the screen and the bots use this) ─────────

export interface MeActions {
  roll: boolean;
  payBail: boolean;
  useJailCard: boolean;
  buy: boolean;
  decline: boolean;
  endTurn: boolean;
  payDebt: boolean;
  bankrupt: boolean;
  bid: boolean;
  /** Lowest valid bid and how much can be bid (the money I have). */
  minBid: number;
  maxBid: number;
  passBid: boolean;
  respondTrade: boolean;
  cancelTrade: boolean;
  propose: boolean;
  build: number[];
  sell: number[];
  mortgage: number[];
  unmortgage: number[];
  resign: boolean;
}

const NO_ACTIONS: MeActions = {
  roll: false,
  payBail: false,
  useJailCard: false,
  buy: false,
  decline: false,
  endTurn: false,
  payDebt: false,
  bankrupt: false,
  bid: false,
  minBid: 0,
  maxBid: 0,
  passBid: false,
  respondTrade: false,
  cancelTrade: false,
  propose: false,
  build: [],
  sell: [],
  mortgage: [],
  unmortgage: [],
  resign: false,
};

export function actionsFor(s: MonoState, id: string | null): MeActions {
  const me = id ? playerById(s, id) : undefined;
  if (!me || s.phase !== "playing" || me.bankrupt) return NO_ACTIONS;
  const a: MeActions = { ...NO_ACTIONS, build: [], sell: [], mortgage: [], unmortgage: [], resign: true };
  if (s.trade?.to === me.id) a.respondTrade = true;
  if (s.trade?.from === me.id) a.cancelTrade = true;
  if (s.step === "auction" && s.auction?.bidder === me.id) {
    a.bid = me.cash > s.auction.bid;
    a.minBid = s.auction.bid + 1;
    a.maxBid = me.cash;
    a.passBid = true;
  }
  if (cur(s).id !== me.id || s.trade) return a;

  const ed = edition(s);
  switch (s.step) {
    case "roll":
      a.roll = true;
      if (me.jail !== null) {
        a.payBail = me.cash >= ed.bail;
        a.useJailCard = me.jailCards.length > 0;
      }
      break;
    case "buy": {
      const sq = squareAt(s, me.pos);
      a.buy = isOwnable(sq) && me.cash >= sq.price;
      a.decline = true;
      break;
    }
    case "manage":
      a.endTurn = true;
      break;
    case "debt":
      a.payDebt = me.cash >= (s.debt?.amount ?? Infinity);
      a.bankrupt = true;
      break;
  }
  const mine = ownedBy(s, me.id);
  if (s.step === "roll" || s.step === "manage") {
    a.build = mine.filter((i) => buildError(s, me.id, i) === null);
    a.unmortgage = mine.filter((i) => unmortgageError(s, me.id, i) === null);
    a.propose = alivePlayers(s).length >= 2;
  }
  if (s.step === "roll" || s.step === "manage" || s.step === "buy" || s.step === "debt") {
    a.sell = mine.filter((i) => sellError(s, me.id, i) === null);
    a.mortgage = mine.filter((i) => mortgageError(s, me.id, i) === null);
  }
  return a;
}

// ── What goes to the clients ───────────────────────────────────────────────

export interface MonoView {
  edition: EditionId;
  phase: MonoPhase;
  settings: { limit: number };
  players: MonoPlayer[];
  hostId: string | null;
  props: (PropState | null)[];
  turn: number;
  step: Step;
  round: number;
  dice: [number, number] | null;
  doubles: number;
  auction: Auction | null;
  trade: Trade | null;
  debt: Debt | null;
  supply: { houses: number; hotels: number };
  events: MonoEvent[];
  eventSeq: number;
  winnerId: string | null;
  standings: Standing[] | null;
  gameNumber: number;
  /** What I can do now. */
  me: MeActions;
}

/** Everything is public in the game; only the deck (the card order) stays on the server. */
export function toView(state: MonoState, viewerId: string | null): MonoView {
  return {
    edition: state.edition,
    phase: state.phase,
    settings: state.settings,
    players: state.players,
    hostId: state.hostId,
    props: state.props,
    turn: state.turn,
    step: state.step,
    round: state.round,
    dice: state.dice,
    doubles: state.doubles,
    auction: state.auction,
    trade: state.trade,
    debt: state.debt,
    supply: state.phase === "playing" ? supply(state) : { houses: HOUSES_TOTAL, hotels: HOTELS_TOTAL },
    events: state.events,
    eventSeq: state.eventSeq,
    winnerId: state.winnerId,
    standings: state.standings,
    gameNumber: state.gameNumber,
    me: actionsFor(state, viewerId),
  };
}
