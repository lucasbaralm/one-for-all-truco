"use client";

import "./conchavo.css";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Eye, Users } from "lucide-react";
import { GameFrame, type MatchEnd, Reactions, headerButton, useEventSounds } from "@/components/roomkit/GameFrame";
import type { SeatSession } from "@/components/roomkit/useSeatSession";
import type { ActionKind } from "@/lib/conchavo/cards";
import type { ConchavoView } from "@/lib/conchavo/engine";
import { CONCHAVO_ERROR_LABEL, type ConchavoClientMessage } from "@/lib/conchavo/protocol";
import { myChips, resultLabel, standingLine } from "@/lib/conchavo/summary";
import { playerColor } from "@/lib/playerColors";
import { CharCard, Coins } from "./Cards";
import { Characters } from "./Characters";
import { Panel } from "./Panel";
import { Reveal, type Shown } from "./Reveal";
import { Rivals } from "./Rivals";
import { Scene } from "./Scene";
import { CONCHAVO_RULES } from "./rules";
import { sfx } from "./sfx";
import { deciding, statusOf } from "./table";

export type ConchavoSession = SeatSession<ConchavoView, ConchavoClientMessage>;

const REVEAL_MS = 2600;
/** The last card stays in sight this long before the end panel covers it. */
const END_MS = 2800;

export default function ConchavoGame({ session, onExit, title }: { session: ConchavoSession; onExit: () => void; title: string }) {
  const { view, me, send } = session;
  const [aim, setAim] = useState<{ step: number; action: ActionKind } | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [sheet, setSheet] = useState(false);
  // A match that was already over when this screen opened (a reload) has nothing left to show.
  const [ended, setEnded] = useState(() => (view?.phase === "game_over" ? view.gameNumber : -1));

  useEventSounds(view, (v) => {
    for (const e of v.events) {
      if (e.t === "declare" && e.action !== "bico") sfx.claim();
      else if (e.t === "block") sfx.block();
      else if (e.t === "coins" && (e.p === me || e.from.some((f) => f.p === me))) sfx.coins(e.gain);
      else if (e.t === "lost") sfx.lost();
      else if (e.t === "doubt") {
        sfx.doubt(e.proven);
        setShown({ id: v.eventSeq, k: "doubt", by: e.by, of: e.of, char: e.char, proven: e.proven });
      } else if (e.t === "peek" && e.char) {
        sfx.peek();
        setShown({ id: v.eventSeq, k: "peek", by: e.p, of: e.target, char: e.char });
      }
    }
  });
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), shown.k === "doubt" ? REVEAL_MS : 2000);
    return () => clearTimeout(t);
  }, [shown]);

  const over = view?.phase === "game_over";
  const gameNumber = view?.gameNumber ?? 0;
  useEffect(() => {
    if (!over) return;
    const t = setTimeout(() => setEnded(gameNumber), END_MS);
    return () => clearTimeout(t);
  }, [over, gameNumber]);

  if (!view) return null;
  const mine = view.players.find((p) => p.id === me);
  const waiting = deciding(view).includes(me);
  // Picking a target belongs to one decision: when the step changes, it is gone.
  const aiming = aim && aim.step === view.stepNo && view.step.k === "action" && waiting ? aim.action : null;
  const targets = aiming ? (view.actions.find((a) => a.action === aiming)?.targets ?? []) : null;
  const act = (action: ActionKind, target: string | null) => {
    setAim(null);
    send({ type: "act", action, target });
  };

  let end: MatchEnd | null = null;
  if (over && ended === gameNumber && view.standings) {
    end = {
      rows: view.standings.map((s) => ({ id: s.playerId, name: s.name, detail: resultLabel(s), stats: standingLine(s), color: playerColor(view.players, s.playerId), rank: s.place })),
      chips: myChips(view.standings.find((s) => s.playerId === me)),
    };
  }

  return (
    <>
      <GameFrame
        game="conchavo"
        session={session}
        title={title}
        onExit={onExit}
        status={statusOf(view, me)}
        myTurn={waiting && (view.step.k === "action" ? "Sua vez" : "Decida")}
        rules={CONCHAVO_RULES}
        errorLabels={CONCHAVO_ERROR_LABEL}
        end={end}
        leaveText="Enquanto você estiver fora, o servidor deixa tudo passar e faz um bico na sua vez. Dá pra voltar pelo mesmo link."
        sfx={sfx}
        tools={
          <button type="button" onClick={() => setSheet(true)} aria-label="Personagens" title="Personagens" className={headerButton}>
            <Users className="h-4 w-4" />
          </button>
        }
      >
        <div className={`cv-table ${mine ? "" : "is-watching"}`} data-step={view.stepNo} data-seq={view.eventSeq}>
          <Rivals session={session} view={view} targets={targets} onPick={(id) => aiming && act(aiming, id)} />
          <Scene view={view} me={me} feed={session.feed} />
          <div className="cv-me">
            {mine ? (
              <div className="cv-hand" data-my-coins={mine.coins} data-my-allies={mine.allies}>
                <div className="cv-hand-cards">
                  {view.hand.map((c) => (
                    <motion.span key={c.card} className="cv-hand-card" initial={{ rotateY: 90 }} animate={{ rotateY: 0 }} transition={{ duration: 0.35 }} data-ally={c.char}>
                      <CharCard char={c.char} />
                    </motion.span>
                  ))}
                  {mine.lost.map((c, i) => (
                    <span key={`lost${i}`} className="cv-hand-card cv-fallen" data-fallen={c}>
                      <CharCard char={c} />
                    </span>
                  ))}
                </div>
                <div className="cv-mine">
                  <Coins n={mine.coins} className="is-big" />
                  <span>{mine.allies === 0 ? "Você está fora" : mine.allies === 1 ? "Último aliado!" : "Seus aliados"}</span>
                  <Reactions session={session} of={me} />
                </div>
              </div>
            ) : (
              <p className="cv-watch">
                <Eye className="h-4 w-4 shrink-0" /> Você está assistindo: as cartas escondidas continuam escondidas.
              </p>
            )}
            <Panel session={session} view={view} aiming={aiming} onAim={(action) => setAim(action && { step: view.stepNo, action })} onAct={act} />
          </div>
          <AnimatePresence>{shown && <Reveal key={shown.id} shown={shown} view={view} me={me} />}</AnimatePresence>
        </div>
      </GameFrame>
      {sheet && <Characters view={view} onClose={() => setSheet(false)} />}
    </>
  );
}
