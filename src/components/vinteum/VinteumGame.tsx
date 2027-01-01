"use client";

import "./vinteum.css";
import { useEffect, useRef, useState } from "react";
import { WifiOff } from "lucide-react";
import { FeedList } from "@/components/feed/EventFeed";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";
import { GameFrame, type MatchEnd, Reactions, type StatusTone } from "@/components/roomkit/GameFrame";
import { TimeBar } from "@/components/roomkit/TimeBar";
import { playerColor } from "@/lib/playerColors";
import { BETS, MIN_BET, type Outcome, TIMING, type VinteumPlayer, type VinteumView, isNatural, total } from "@/lib/vinteum/engine";
import { OUTCOME_LABEL, VINTEUM_ERROR_LABEL, chipsLabel, listNames, myChips, resultLabel, standingLine, totalLabel } from "@/lib/vinteum/feed";
import { BetSpot, Chip } from "./Chips";
import { Hand } from "./PlayingCard";
import { VINTEUM_RULES } from "./rules";
import { sfx } from "./sfx";
import { useHouseReveal } from "./useHouseReveal";
import type { VinteumSession } from "./VinteumRoom";

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const OUTCOME_KIND: Record<Outcome, "good" | "even" | "bad"> = { natural: "good", win: "good", push: "even", lose: "bad", bust: "bad" };

/** What a seat's chips read: the round is only paid on screen after the house opens its cards. */
const chipsShown = (p: VinteumPlayer, paid: boolean) => (p.outcome && !paid ? p.chips - p.bet - p.gain : p.chips);

export default function VinteumGame({ session, onExit, title }: { session: VinteumSession; onExit: () => void; title: string }) {
  return session.view ? <Table view={session.view} session={session} onExit={onExit} title={title} /> : null;
}

function Table({ view, session, onExit, title }: { view: VinteumView; session: VinteumSession; onExit: () => void; title: string }) {
  const { me, serverNow } = session;
  const { phase, round, players } = view;
  const { shown, done } = useHouseReveal(view, serverNow);
  const mine = players.find((p) => p.id === me);
  const others = players.filter((p) => p.id !== me);
  const inRound = !!mine && mine.outAt === 0;
  const mustBet = phase === "betting" && inRound && mine.bet === 0;
  const mustPlay = phase === "playing" && !!mine && mine.bet > 0 && !mine.done;
  const opening = phase === "result" && !done;
  const paid = phase === "game_over" || (phase === "result" && done);
  const waiting = players.filter((p) => (phase === "betting" ? p.outAt === 0 && p.bet === 0 : phase === "playing" && p.bet > 0 && !p.done));
  // The seats already say who is thinking: with many, the line only counts them.
  const waitingNames = waiting.length > 2 ? `${waiting.length} jogadores` : listNames(waiting.map((p) => p.name));

  // ── sounds
  const myCards = mine?.cards.length ?? 0;
  const heard = useRef({ cards: myCards, shown, done });
  useEffect(() => {
    const before = heard.current;
    heard.current = { cards: myCards, shown, done };
    if (myCards > before.cards) sfx.card();
    if (opening && shown > before.shown) sfx.turn();
    if (phase === "result" && done && !before.done && mine?.outcome) {
      const kind = OUTCOME_KIND[mine.outcome];
      if (mine.outcome === "natural") sfx.natural();
      else if (kind === "good") sfx.good();
      else if (kind === "even") sfx.even();
      else sfx.bad();
    }
  }, [myCards, shown, done, opening, phase, mine?.outcome]);

  // ── status line
  const status = ((): { text: string; tone?: StatusTone } => {
    const lead = `Rodada ${round} de ${view.rounds}`;
    if (phase === "game_over") return { text: "Fim das rodadas" };
    if (phase === "betting") return mustBet ? { text: `${lead}: faça a sua aposta`, tone: "me" } : { text: `${lead}: esperando ${waitingNames}` };
    if (phase === "playing") {
      if (mustPlay) return { text: "Sua vez: mais uma ou parar?", tone: "me" };
      const points = mine && mine.bet > 0 ? total(mine.cards).points : 0;
      const lead2 = points > 21 ? "Você estourou" : mine && mine.bet > 0 ? `Você está com ${points}` : "As mãos estão em jogo";
      return { text: `${lead2}. Esperando ${waitingNames}`, tone: points > 21 ? "bad" : "info" };
    }
    if (!done) return { text: "A banca abre as cartas…" };
    if (!mine?.outcome) return { text: "Resultado da rodada" };
    if (mine.gain === 0) return { text: "Empate: a aposta volta pra você" };
    return mine.gain > 0 ? { text: `Você ganhou ${chipsLabel(mine.gain)}!`, tone: "good" } : { text: `Você perdeu ${chipsLabel(-mine.gain)}`, tone: "bad" };
  })();

  const end: MatchEnd | null =
    phase === "game_over" && view.standings
      ? {
          rows: view.standings.map((s) => ({ id: s.playerId, name: s.name, color: playerColor(players, s.playerId), detail: resultLabel(s), stats: standingLine(s) })),
          chips: myChips(view.standings.find((s) => s.playerId === me)),
        }
      : null;

  // The lines about the result wait for the cards too.
  const feed = opening ? session.feed.slice(0, -view.events.length) : session.feed;

  const house = opening ? view.house.map((c, i) => (i < shown ? c : null)).slice(0, Math.max(2, shown)) : view.house;
  const houseUp = house.filter((c): c is number => c !== null);

  return (
    <GameFrame
      game="vinteum"
      session={{ ...session, feed }}
      title={title}
      onExit={onExit}
      status={status}
      myTurn={mustBet ? "Faça a sua aposta" : mustPlay ? "Sua vez no 21" : false}
      rules={VINTEUM_RULES}
      errorLabels={VINTEUM_ERROR_LABEL}
      end={end}
      leaveText="Enquanto você estiver fora, a sua mão aposta o mínimo e para. Dá pra voltar pelo mesmo link."
      sfx={sfx}
    >
      <div className="v21-table" data-v21-phase={phase} data-v21-round={round}>
        <div className="v21-flags" aria-hidden="true" />

        <section className="v21-house" aria-label="A banca" data-v21-house="">
          <div className="v21-label">
            <strong>Banca</strong>
            <span>para no 17</span>
          </div>
          {house.length > 0 ? (
            <Hand cards={house} round={round} turned />
          ) : (
            <div className="v21-hand" aria-hidden="true">
              <div className="v21-slot" />
              <div className="v21-slot" />
            </div>
          )}
          <div className="v21-label v21-label-end">
            {houseUp.length > 0 && (
              <b className={`v21-total ${houseUp.length === house.length && total(houseUp).points > 21 ? "v21-over" : ""}`} data-v21-total="house">
                {totalLabel(houseUp, houseUp.length === house.length)}
              </b>
            )}
          </div>
        </section>

        <p className="v21-round">
          Rodada <b>{round}</b>/{view.rounds}
        </p>
        <div className="v21-feed">
          <FeedList entries={feed} visible={3} />
        </div>

        <section className="v21-seats" data-count={others.length} aria-label="Os outros jogadores">
          {others.map((p) => (
            <Seat key={p.id} player={p} view={view} paid={paid} session={session} color={playerColor(players, p.id)} />
          ))}
        </section>

        {mine ? (
          <section className="v21-me" aria-label="Você" data-v21-me="">
            <Reactions session={session} of={me} />
            <div className="v21-mine">
              {mine.cards.length > 0 ? (
                <>
                  <Hand cards={mine.cards} round={round} />
                  <b className={`v21-total v21-total-big ${total(mine.cards).points > 21 ? "v21-over" : ""}`} data-v21-total="me">
                    {totalLabel(mine.cards, mine.done)}
                  </b>
                  <BetSpot amount={mine.bet} />
                </>
              ) : null}
              {mine.cards.length === 0 && mine.outAt === 0 && mine.bet > 0 && <BetSpot amount={mine.bet} className="v21-spot-big" />}
              {mustBet && <PendingSpot />}
              {mine.outAt > 0 && mine.cards.length === 0 && <p className="v21-note">Suas fichas acabaram na {mine.outAt}ª rodada. Você pode assistir até o fim ou sair quando quiser.</p>}
            </div>
            <div className="v21-panel">
              <p className="v21-purse">
                Suas fichas: <b data-v21-chips="me">{chipsShown(mine, paid)}</b>
              </p>
              {/* never inside an animation: the match depends on these buttons */}
              {mustBet && <Betting key={`${view.gameNumber}-${round}`} chips={mine.chips} onBet={(amount) => session.send({ type: "bet", amount })} />}
              {mustPlay && <Playing key={`${view.gameNumber}-${round}`} bet={mine.bet} cards={myCards} canDouble={view.canDouble} send={session.send} />}
              {!mustBet && !mustPlay && phase !== "result" && phase !== "game_over" && inRound && (
                <p className="v21-note" data-v21-wait="">
                  {phase === "betting" ? "Aposta feita." : total(mine.cards).points > 21 ? "Passou de 21." : isNatural(mine.cards) ? "21 de cara!" : "Você parou."} Esperando {waitingNames}.
                </p>
              )}
              {phase === "result" && mine.outcome && (
                <p className={`v21-result ${paid ? `v21-${OUTCOME_KIND[mine.outcome]}` : ""}`} data-v21-outcome={paid ? mine.outcome : ""}>
                  {paid ? (
                    <>
                      {OUTCOME_LABEL[mine.outcome]} <b>{mine.gain === 0 ? "" : signed(mine.gain)}</b>
                    </>
                  ) : (
                    "Agora é com a banca…"
                  )}
                </p>
              )}
              {(phase === "betting" || phase === "playing") && inRound && <Clock view={view} serverNow={serverNow} ticking={mustBet || mustPlay} />}
            </div>
          </section>
        ) : (
          <section className="v21-me v21-watching">
            <p className="v21-note">Você está assistindo. {waitingNames && `Esperando ${waitingNames}.`}</p>
            {(phase === "betting" || phase === "playing") && <Clock view={view} serverNow={serverNow} />}
          </section>
        )}
      </div>
    </GameFrame>
  );
}

function Clock({ view, serverNow, ticking = false }: { view: VinteumView; serverNow: () => number; ticking?: boolean }) {
  return <TimeBar deadline={view.deadline} totalMs={view.phase === "betting" ? TIMING.BET_MS : TIMING.PLAY_MS} serverNow={serverNow} ticking={ticking} className="v21-clock" />;
}

// ── the bet ────────────────────────────────────────────────────────────────

/** The empty circle on the felt while I choose. */
function PendingSpot() {
  return (
    <p className="v21-note v21-hint">
      Toque nas fichas pra montar a aposta.
      <br />
      São de brincadeira: só valem nesta partida.
    </p>
  );
}

function Betting({ chips, onBet }: { chips: number; onBet: (amount: number) => void }) {
  const [amount, setAmount] = useState(0);
  const [sent, setSent] = useState(false);
  // If the answer doesn't come (the connection dropped at the wrong moment), the button works again.
  useEffect(() => {
    if (!sent) return;
    const t = setTimeout(() => setSent(false), 1500);
    return () => clearTimeout(t);
  }, [sent]);
  const least = Math.min(MIN_BET, chips);
  const put = (n: number) => {
    sfx.chip();
    setAmount(n);
  };
  return (
    <div className="v21-controls" data-v21-betting={amount}>
      <div className="v21-chips">
        {BETS.map((v) => (
          <button key={v} type="button" disabled={amount + v > chips} onClick={() => put(amount + v)} aria-label={`Pôr ${v} fichas`} data-v21-chip={v}>
            <Chip value={v} />
          </button>
        ))}
        <button type="button" className="v21-btn v21-small" disabled={amount === chips} onClick={() => put(chips)} data-v21-chip="all">
          Tudo
        </button>
        <button type="button" className="v21-btn v21-small" disabled={amount === 0} onClick={() => setAmount(0)} data-v21-chip="clear">
          Limpar
        </button>
      </div>
      <button
        type="button"
        className="v21-btn v21-main"
        disabled={amount < least || sent}
        onClick={() => {
          setSent(true);
          onBet(amount);
        }}
        data-v21-bet=""
      >
        {amount < least ? `Aposte pelo menos ${least}` : `Apostar ${amount}`}
      </button>
    </div>
  );
}

// ── the hand ───────────────────────────────────────────────────────────────

function Playing({ bet, cards, canDouble, send }: { bet: number; cards: number; canDouble: boolean; send: VinteumSession["send"] }) {
  // The number of cards I had when I pressed: a double tap must not ask for two cards.
  const [asked, setAsked] = useState<number | null>(null);
  useEffect(() => {
    if (asked === null) return;
    const t = setTimeout(() => setAsked(null), 1500);
    return () => clearTimeout(t);
  }, [asked]);
  const busy = asked === cards;
  const act = (type: "hit" | "stand" | "double") => {
    setAsked(cards);
    send({ type });
  };
  return (
    <div className="v21-controls v21-moves">
      <button type="button" className="v21-btn v21-main" disabled={busy} onClick={() => act("hit")} data-v21-move="hit">
        Mais uma
      </button>
      <button type="button" className="v21-btn v21-stop" disabled={busy} onClick={() => act("stand")} data-v21-move="stand">
        Parar
      </button>
      <button type="button" className="v21-btn" disabled={busy || !canDouble} onClick={() => act("double")} data-v21-move="double">
        Dobrar <small>(+{bet})</small>
      </button>
    </div>
  );
}

// ── the others ─────────────────────────────────────────────────────────────

function Seat({ player: p, view, paid, session, color }: { player: VinteumPlayer; view: VinteumView; paid: boolean; session: VinteumSession; color: string }) {
  const { phase } = view;
  const points = total(p.cards).points;
  const out = p.outAt > 0 && p.cards.length === 0;
  const note = ((): { text: string; kind: string } => {
    if (out) return { text: "sem fichas", kind: "off" };
    if (paid && p.outcome) return { text: `${OUTCOME_LABEL[p.outcome]}${p.gain === 0 ? "" : ` ${signed(p.gain)}`}`, kind: OUTCOME_KIND[p.outcome] };
    if (phase === "betting") return p.bet > 0 ? { text: `apostou ${p.bet}`, kind: "set" } : { text: "apostando…", kind: "wait" };
    if (points > 21) return { text: "Estourou", kind: "bad" };
    if (isNatural(p.cards)) return { text: "21 de cara!", kind: "good" };
    return p.done ? { text: p.doubled ? "dobrou" : "parou", kind: "set" } : { text: "pensando…", kind: "wait" };
  })();
  return (
    <div className={`v21-seat ${out ? "v21-out" : ""}`} style={{ borderColor: color }} data-v21-seat={p.id}>
      <Reactions session={session} of={p.id} />
      <div className="v21-who">
        <PlayerAvatar avatarUrl={p.avatarUrl} name={p.name} className="v21-avatar" />
        <span className="v21-name">{p.name}</span>
        {!p.connected && <WifiOff className="h-3 w-3 shrink-0 text-red-300" aria-label="sem conexão" />}
        <b className="v21-seatchips" data-v21-chips={p.id}>
          {chipsShown(p, paid)}
        </b>
      </div>
      <div className="v21-seathand">
        {p.cards.length > 0 ? (
          <>
            <Hand cards={p.cards} round={view.round} />
            <b className={`v21-total ${points > 21 ? "v21-over" : ""}`} data-v21-total={p.id}>
              {totalLabel(p.cards, p.done)}
            </b>
          </>
        ) : (
          p.bet > 0 && <Chip value={p.bet >= 50 ? 50 : p.bet >= 25 ? 25 : p.bet >= 10 ? 10 : 5} label={String(p.bet)} />
        )}
      </div>
      <p className={`v21-note-pill v21-${note.kind}`}>
        {note.text}
        {p.cards.length > 0 && !(paid && p.outcome) && <span> · {p.bet}</span>}
      </p>
    </div>
  );
}
