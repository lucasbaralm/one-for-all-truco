// The part of the history feed that is the same in every game: when the list starts over, and who dropped or came back.
// Each game only turns the events of a view into lines.

import type { FeedInput } from "@/lib/feed";
import { playerColor } from "@/lib/playerColors";
import type { Seat } from "./seats";

export interface FeedDiff {
  /** New match (or lobby): the list starts from zero. */
  reset: boolean;
  items: FeedInput[];
}

export interface FeedView {
  phase: string;
  players: Seat[];
  gameNumber: number;
  eventSeq: number;
  events: { t: string }[];
}

/** `lines` = the feed lines of this view's events, for `me`. */
export function diffWith<V extends FeedView>(lines: (view: V, me: string | null) => FeedInput[], prev: V | null, next: V, me: string | null): FeedDiff {
  if (next.phase === "lobby") return { reset: true, items: [] };
  // First screen: a match that just began is announced; one already under way (a reload) doesn't invent history.
  if (!prev) return { reset: true, items: next.events.some((e) => e.t === "start") ? lines(next, me) : [] };
  if (prev.phase === "lobby" || next.gameNumber !== prev.gameNumber) return { reset: true, items: lines(next, me) };
  const items = next.eventSeq > prev.eventSeq ? lines(next, me) : [];
  for (const p of next.players) {
    const before = prev.players.find((x) => x.id === p.id);
    if (!before || p.id === me || before.connected === p.connected) continue;
    items.push({ text: `📡 ${p.name} ${p.connected ? "voltou pra partida" : "desconectou"}`, tone: p.connected ? "good" : "bad", color: playerColor(next.players, p.id) });
  }
  return { reset: false, items };
}
