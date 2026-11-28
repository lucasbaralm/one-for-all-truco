// AI of the Monopoly / Banco Imobiliário bots. Three levels:
//  • easy: buys at random (~60% of the times it can) and spends everything, builds little, makes
//             low and random bids. Only accepts trades that cost it nothing.
//  • medium: buys when a reserve is left over (~$150), chases completing color groups, builds
//             evenly keeping the reserve and bids up to ~90% of the value.
//  • hard: smaller reserve (more aggressive), values completing AND blocking groups (orange and red
//             even more), builds up to 3 houses fast, bids up to ~110% of the value (much more if
//             it completes the group) and mortgages/unmortgages smartly to keep the money working.
//
// Always returns a protocol message that the engine ACCEPTS now (the simulation checks): what is
// possible comes from `actionsFor`, the same list the screen uses. The bot only looks at what a real
// player can see. It does not propose trades, it only answers the ones it receives (decideTrade).

import { BotLevel, Bundle, MeActions, MonoState, Trade, actionsFor, buildError, edition as editionOf, mortgage, ownedBy, ownsGroup, playerById, sellBuilding, supply, tradeError } from "./engine";
import { Group, OwnableSquare, Square, groupSquares, isOwnable, mortgageValue, unmortgageCost } from "./editions";
import type { MonoClientMessage } from "./protocol";

type Rng = () => number;
type Street = Extract<Square, { kind: "street" }>;

const isStreet = (sq: Square): sq is Street => sq.kind === "street";
const squareAt = (s: MonoState, i: number): Square => editionOf(s).squares[i];

/** How each level plays; the rest of the AI only consults this table. */
interface Style {
  /** Chance of buying a square it can afford (only easy rolls the dice on it). */
  buyChance: number;
  /** Money left over after buying on the turn. */
  buyReserve: number;
  /** Money left over after a bid (completing a group, anything goes). */
  bidReserve: number;
  /** Up to what fraction of the price it bids, without the group bonus (easy picks between 30% and 70%, ignores this). */
  bidMult: number;
  /** Money left over after building the 1st to 3rd house, and after the 4th / hotel. */
  buildReserve: number;
  topReserve: number;
  /** Chance of building when it can, and the highest level (houses) it reaches. */
  buildChance: number;
  maxBuild: number;
  /** Money left over after lifting a mortgage, and the chance of doing it. */
  unmortgageReserve: number;
  unmortgageChance: number;
}

const STYLE: Record<BotLevel, Style> = {
  easy: { buyChance: 0.6, buyReserve: 0, bidReserve: 0, bidMult: 0.5, buildReserve: 100, topReserve: 400, buildChance: 0.3, maxBuild: 3, unmortgageReserve: 100, unmortgageChance: 0.4 },
  medium: { buyChance: 1, buyReserve: 150, bidReserve: 100, bidMult: 0.9, buildReserve: 150, topReserve: 350, buildChance: 1, maxBuild: 5, unmortgageReserve: 200, unmortgageChance: 1 },
  hard: { buyChance: 1, buyReserve: 75, bidReserve: 50, bidMult: 1.1, buildReserve: 75, topReserve: 250, buildChance: 1, maxBuild: 5, unmortgageReserve: 150, unmortgageChance: 1 },
};
/** A level the server does not know (outside data) plays like medium, instead of crashing. */
const styleOf = (level: BotLevel): Style => STYLE[level] ?? STYLE.medium;

// ── Reading the board ──────────────────────────────────────────────────────

/** The other streets of the color of street `idx` (empty if the square is not a street). */
function groupMates(s: MonoState, idx: number): number[] {
  const sq = squareAt(s, idx);
  return isStreet(sq) ? groupSquares(editionOf(s), sq.group).filter((i) => i !== idx) : [];
}

/** With square `idx`, does `id` complete the color group (already has all the others)? */
function completesGroup(s: MonoState, id: string, idx: number): boolean {
  const mates = groupMates(s, idx);
  return mates.length > 0 && mates.every((i) => s.props[i]?.owner === id);
}

/** If an opponent takes square `idx`, does it complete the group? (all the others are already theirs) */
function blocksGroup(s: MonoState, id: string, idx: number): boolean {
  const mates = groupMates(s, idx);
  if (mates.length === 0) return false;
  const owner = s.props[mates[0]]?.owner;
  return !!owner && owner !== id && mates.every((i) => s.props[i]?.owner === owner);
}

/** Does `id` own the whole color group of square `idx`? */
function inOwnedGroup(s: MonoState, id: string, idx: number): boolean {
  const sq = squareAt(s, idx);
  return isStreet(sq) && ownsGroup(s, id, sq.group);
}

/** Orange and red: the colors that pay the most (the opponent lands on them right after jail). */
const isHot = (sq: Square) => isStreet(sq) && (sq.group === "orange" || sq.group === "red");

const unownedCount = (s: MonoState) => s.props.filter((p) => p && p.owner === null).length;

const byIdx = <T extends { idx: number }>(a: T, b: T) => a.idx - b.idx;

// ── Rolling (and jail) ─────────────────────────────────────────────────────

/** Is it worth paying bail? Easy decides by luck; hard leaves early, but late in the game jail is the safest place. */
function wantsBail(s: MonoState, cash: number, level: BotLevel, rng: Rng): boolean {
  const left = cash - editionOf(s).bail;
  if (level === "easy") return left >= 50 && rng() < 0.5;
  if (level === "medium") return left >= 250;
  return left >= 150 && unownedCount(s) >= 6;
}

function rollMove(s: MonoState, id: string, a: MeActions, level: BotLevel, rng: Rng): MonoClientMessage {
  const me = playerById(s, id)!;
  if (me.jail !== null) {
    if (a.useJailCard) return { type: "use_card" };
    if (a.payBail && wantsBail(s, me.cash, level, rng)) return { type: "pay_bail" };
  }
  return { type: "roll" };
}

// ── Buying ─────────────────────────────────────────────────────────────────

function wantsToBuy(s: MonoState, id: string, level: BotLevel, rng: Rng): boolean {
  const me = playerById(s, id)!;
  const sq = squareAt(s, me.pos);
  if (!isOwnable(sq)) return false;
  const st = styleOf(level);
  const left = me.cash - sq.price;
  if (left < 0) return false;
  if (level === "easy") return rng() < st.buyChance;
  const completes = completesGroup(s, id, me.pos);
  if (completes) return true;
  // Hard also buys to stop the opponent from completing the group, and is willing to spend more on the hot colors.
  if (level === "hard" && blocksGroup(s, id, me.pos)) return true;
  return left >= (level === "hard" && isHot(sq) ? 25 : st.buyReserve);
}

function buyMove(s: MonoState, id: string, a: MeActions, level: BotLevel, rng: Rng): MonoClientMessage {
  return a.buy && wantsToBuy(s, id, level, rng) ? { type: "buy" } : { type: "decline" };
}

// ── Auction ────────────────────────────────────────────────────────────────

/** The most this bot pays for the square at auction (already respecting what is left in its pocket). */
function auctionCeiling(s: MonoState, id: string, level: BotLevel, rng: Rng): number {
  const auction = s.auction!;
  const sq = squareAt(s, auction.sq) as OwnableSquare;
  const me = playerById(s, id)!;
  const st = styleOf(level);
  const completes = completesGroup(s, id, auction.sq);
  let worth: number;
  if (level === "easy") worth = sq.price * (0.3 + 0.4 * rng());
  else if (level === "medium") worth = sq.price * (completes ? 1.3 : st.bidMult);
  else worth = sq.price * (completes ? 2 : blocksGroup(s, id, auction.sq) ? 1.4 : st.bidMult) * (isHot(sq) ? 1.1 : 1);
  return Math.floor(Math.min(worth, me.cash - (completes ? 0 : st.bidReserve)));
}

function auctionMove(s: MonoState, id: string, a: MeActions, level: BotLevel, rng: Rng): MonoClientMessage {
  const auction = s.auction!;
  const sq = squareAt(s, auction.sq) as OwnableSquare;
  // Climbs in steps proportional to the price (otherwise a $400 auction would take 40 bids of $10).
  const step = Math.max(10, Math.round(sq.price / 100) * 10);
  const raise = level === "easy" ? step * (1 + Math.floor(rng() * 2)) : step;
  const amount = Math.min(auction.bid + raise, auctionCeiling(s, id, level, rng));
  return a.bid && amount >= a.minBid && amount <= a.maxBid ? { type: "bid", amount } : { type: "pass_bid" };
}

// ── Debt: raise money or go bankrupt ───────────────────────────────────────

/** The next thing to sell/mortgage: the one worth the least to whoever stays (house before lot, completed group last). */
function pickLiquidation(s: MonoState, id: string, a: MeActions): MonoClientMessage | null {
  const options: { msg: MonoClientMessage; value: number }[] = [
    ...a.sell.map((idx) => ({ msg: { type: "sell", sq: idx } as MonoClientMessage, value: (squareAt(s, idx) as Street).houseCost })),
    ...a.mortgage.map((idx) => ({ msg: { type: "mortgage", sq: idx } as MonoClientMessage, value: (squareAt(s, idx) as OwnableSquare).price * (inOwnedGroup(s, id, idx) ? 2 : 1) })),
  ];
  // The sort is stable: on a tie, the house (which comes first) goes before the lot.
  options.sort((x, y) => x.value - y.value);
  return options[0]?.msg ?? null;
}

/**
 * The steps (sell a house, mortgage) that make the debt payable, rehearsed on the engine as a dry run; `[]` =
 * can already pay; null = not even selling everything the rules allow. (Only that way do I know it is worth
 * dismantling the assets: whoever is going to go bankrupt hands everything whole to the creditor.)
 */
function liquidationPlan(start: MonoState, id: string): MonoClientMessage[] | null {
  const plan: MonoClientMessage[] = [];
  let s = start;
  for (let guard = 0; guard < 200; guard++) {
    const a = actionsFor(s, id);
    if (a.payDebt) return plan;
    const next = pickLiquidation(s, id, a);
    if (!next) return null;
    const r = next.type === "sell" ? sellBuilding(s, id, next.sq) : next.type === "mortgage" ? mortgage(s, id, next.sq) : null;
    if (!r || !r.ok) return null;
    plan.push(next);
    s = r.state;
  }
  return null;
}

function debtMove(s: MonoState, id: string): MonoClientMessage {
  const plan = liquidationPlan(s, id);
  if (!plan) return { type: "bankrupt" };
  return plan[0] ?? { type: "pay_debt" };
}

// ── Free phase: build, lift mortgage, end ──────────────────────────────────

/** A building the bot wants to do (legal under the rules, ignoring money). */
interface Wish {
  idx: number;
  cost: number;
  /** Level (houses) the street will have. */
  level: number;
  /** Rent gained per money spent. */
  roi: number;
  /** Money the bot wants to have BEFORE building (cost + reserve). */
  need: number;
}

function wishes(s: MonoState, id: string, st: Style): Wish[] {
  const sup = supply(s);
  const out: Wish[] = [];
  for (const idx of ownedBy(s, id)) {
    const sq = squareAt(s, idx);
    if (!isStreet(sq)) continue;
    // "no money" does not eliminate the desire (the engine checks it last); any other reason does.
    const err = buildError(s, id, idx);
    if (err !== null && err !== "not_enough_cash") continue;
    const houses = s.props[idx]!.houses;
    if (houses === 4 ? sup.hotels <= 0 : sup.houses <= 0) continue;
    const level = houses + 1;
    if (level > st.maxBuild) continue;
    out.push({ idx, cost: sq.houseCost, level, roi: (sq.rent[level] - sq.rent[level - 1]) / sq.houseCost, need: sq.houseCost + (level <= 3 ? st.buildReserve : st.topReserve) });
  }
  return out;
}

/** How much the bot wants to keep a property (the least valuable ones are the first to be mortgaged). */
function keepValue(s: MonoState, id: string, idx: number): number {
  const sq = squareAt(s, idx) as OwnableSquare;
  return sq.price + 50 * groupMates(s, idx).filter((i) => s.props[i]?.owner === id).length;
}

function manageMove(s: MonoState, id: string, a: MeActions, level: BotLevel, rng: Rng): MonoClientMessage {
  const me = playerById(s, id)!;
  const st = styleOf(level);
  const wish = wishes(s, id, st);

  const unmortgageable = (pool: number[]) =>
    pool
      .filter((i) => me.cash - unmortgageCost(squareAt(s, i) as OwnableSquare) >= st.unmortgageReserve)
      .sort((x, y) => (squareAt(s, y) as OwnableSquare).price - (squareAt(s, x) as OwnableSquare).price || x - y);

  // 1. Mortgage inside a group that is already mine: goes first (with it in the group I cannot build).
  const lock = unmortgageable(a.unmortgage.filter((i) => inOwnedGroup(s, id, i)));
  if (lock.length > 0 && rng() < st.unmortgageChance) return { type: "unmortgage", sq: lock[0] };

  // 2. Build: the street that gives the most rent per money spent.
  const doable = wish.filter((w) => me.cash >= w.need).sort((x, y) => y.roi - x.roi || x.idx - y.idx);
  if (doable.length > 0 && rng() < st.buildChance) return { type: "build", sq: doable[0].idx };

  // 3. (hard) a little short of building up to the 3rd house: mortgages the least valuable to complete the money.
  if (level === "hard") {
    const goal = wish.filter((w) => w.level <= 3 && me.cash < w.need).sort((x, y) => x.cost - y.cost || x.idx - y.idx)[0];
    if (goal) {
      const pool = a.mortgage
        .filter((i) => !inOwnedGroup(s, id, i))
        .map((idx) => ({ idx, keep: keepValue(s, id, idx), got: mortgageValue(squareAt(s, idx) as OwnableSquare) }))
        .sort((x, y) => x.keep - y.keep || byIdx(x, y));
      let got = 0;
      for (const c of pool) {
        got += c.got;
        if (me.cash + got >= goal.need) return { type: "mortgage", sq: pool[0].idx };
      }
    }
  }

  // 4. Lift the other mortgages, but only when there is no building waiting for money (otherwise the bot
  // would mortgage and unmortgage the same house in circles).
  if (wish.length === 0) {
    const rest = unmortgageable(a.unmortgage);
    if (rest.length > 0 && rng() < st.unmortgageChance) return { type: "unmortgage", sq: rest[0] };
  }
  return { type: "end_turn" };
}

// ── Received trade ─────────────────────────────────────────────────────────

const JAIL_CARD_VALUE = 50;

/** What having the whole color group is worth (double rent, being able to build): a big bonus over the price. */
function groupBonus(s: MonoState, group: Group): number {
  const total = groupSquares(editionOf(s), group).reduce((sum, i) => sum + (squareAt(s, i) as OwnableSquare).price, 0);
  return 200 + Math.round(total / 2);
}

const faceValue = (s: MonoState, idx: number) => {
  const sq = squareAt(s, idx) as OwnableSquare;
  return s.props[idx]?.mortgaged ? mortgageValue(sq) : sq.price;
};
const bundleValue = (s: MonoState, b: Bundle) => b.cash + b.props.reduce((sum, i) => sum + faceValue(s, i), 0) + b.jailCards * JAIL_CARD_VALUE;

/** The color groups that `id` comes to have whole with the trade, and the ones it stops having. */
function groupsChanged(s: MonoState, t: Trade, id: string): { gained: Group[]; lost: Group[] } {
  const ed = editionOf(s);
  const ownerAfter = (i: number) => (t.give.props.includes(i) ? t.to : t.take.props.includes(i) ? t.from : (s.props[i]?.owner ?? null));
  const groups = new Set<Group>();
  for (const sq of ed.squares) if (isStreet(sq)) groups.add(sq.group);
  const gained: Group[] = [];
  const lost: Group[] = [];
  for (const g of groups) {
    const squares = groupSquares(ed, g);
    const before = squares.every((i) => s.props[i]?.owner === id);
    const after = squares.every((i) => ownerAfter(i) === id);
    if (after && !before) gained.push(g);
    else if (before && !after) lost.push(g);
  }
  return { gained, lost };
}

/** How much the trade must be worth in the bot's favor, per level: gain ≥ giveaway × percentage / 100 (integers, so 1.1 × 100 does not give 110.00000000000001). */
const TRADE_PERCENT: Record<BotLevel, number> = { easy: 100, medium: 110, hard: 125 };

/**
 * Answers a trade proposal addressed to the bot: compares what it gains with what it gives.
 * A property is worth its price (mortgaged, half); completing a color group is worth a big bonus,
 * for whoever completes it, and so it also weighs against whoever HANDS OVER the piece that completes the opponent's group.
 */
export function decideTrade(state: MonoState, playerId: string, level: BotLevel): "accept" | "decline" {
  const t = state.trade;
  if (state.phase !== "playing" || !t || t.to !== playerId) return "decline";
  if (tradeError(state, t)) return "decline";
  const mine = groupsChanged(state, t, playerId);
  const theirs = groupsChanged(state, t, t.from);

  const gain = bundleValue(state, t.give) + mine.gained.reduce((sum, g) => sum + groupBonus(state, g), 0);
  const loss = bundleValue(state, t.take) + theirs.gained.reduce((sum, g) => sum + groupBonus(state, g), 0) + mine.lost.reduce((sum, g) => sum + groupBonus(state, g), 0);
  if (gain <= 0) return "decline";
  if (gain * 100 < (TRADE_PERCENT[level] ?? TRADE_PERCENT.medium) * loss) return "decline";
  // Hard never hands over the group that completes the opponent's without receiving at least double.
  if (level === "hard" && theirs.gained.length > 0 && gain < 2 * loss) return "decline";
  return "accept";
}

// ── The move ───────────────────────────────────────────────────────────────

/** Returns the move of `playerId` now; if there is nothing to do (not their turn), `end_turn`, which the engine refuses with no effect. */
export function chooseBotAction(state: MonoState, playerId: string, level: BotLevel, rng: Rng): MonoClientMessage {
  const idle: MonoClientMessage = { type: "end_turn" };
  const me = playerById(state, playerId);
  if (state.phase !== "playing" || !me || me.bankrupt) return idle;
  const a = actionsFor(state, playerId);

  if (state.step === "auction") return a.bid || a.passBid ? auctionMove(state, playerId, a, level, rng) : idle;

  // A pending trade locks everything: whoever received it answers, whoever proposed (a human who disappeared) cancels.
  if (state.trade) {
    if (a.respondTrade) return decideTrade(state, playerId, level) === "accept" ? { type: "accept_trade" } : { type: "decline_trade" };
    return a.cancelTrade ? { type: "cancel_trade" } : idle;
  }

  switch (state.step) {
    case "roll":
      return a.roll ? rollMove(state, playerId, a, level, rng) : idle;
    case "buy":
      return a.decline ? buyMove(state, playerId, a, level, rng) : idle;
    case "debt":
      return a.bankrupt ? debtMove(state, playerId) : idle;
    case "manage":
      return a.endTurn ? manageMove(state, playerId, a, level, rng) : idle;
  }
  return idle;
}
