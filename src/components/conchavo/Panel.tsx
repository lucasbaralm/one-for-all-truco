"use client";

import { type ReactNode, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { FeedList } from "@/components/feed/EventFeed";
import { TimeBar } from "@/components/roomkit/TimeBar";
import { ACTIONS, type ActionKind, type Char, RANSOM } from "@/lib/conchavo/cards";
import type { ConchavoView } from "@/lib/conchavo/engine";
import { ACTION_INFO, CHAR_INFO } from "@/lib/conchavo/labels";
import { charColor } from "./Cards";
import type { ConchavoSession } from "./ConchavoGame";
import { Coin, Portrait } from "./Portraits";
import { CHAR_ACTIONS, type Honesty, PLAIN_ACTIONS, claimOf, deciding, honestyOf, stepMs } from "./table";

/** Only on my own screen: do I have what I am about to say? */
function Mark({ honesty }: { honesty: Honesty }) {
  if (honesty === "free") return null;
  return <span className={`cv-mark is-${honesty}`}>{honesty === "honest" ? "✓ tenho" : "🎭 blefe"}</span>;
}

function Choice({ char, title, hint, honesty = "free", cost, icon, tone = "", disabled, onClick, data }: { char: Char | null; title: string; hint?: string; honesty?: Honesty; cost?: number; icon?: string; tone?: string; disabled?: boolean; onClick: () => void; data: Record<string, string> }) {
  return (
    <button type="button" className={`cv-btn is-${honesty} ${tone}`} style={charColor(char)} disabled={disabled} onClick={onClick} data-honesty={honesty} {...data}>
      {char ? <Portrait char={char} className="cv-btn-art" /> : icon && <span className="cv-btn-icon">{icon}</span>}
      <span className="cv-btn-text">
        <b>{title}</b>
        {hint && <small>{hint}</small>}
      </span>
      <span className="cv-btn-side">
        {!!cost && (
          <span className="cv-cost">
            {cost}
            <Coin className="h-3.5 w-3.5" />
          </span>
        )}
        <Mark honesty={honesty} />
      </span>
    </button>
  );
}

interface PanelProps {
  session: ConchavoSession;
  view: ConchavoView;
  /** The action waiting for a target. */
  aiming: ActionKind | null;
  onAim: (action: ActionKind | null) => void;
  onAct: (action: ActionKind, target: string | null) => void;
}

/** My decisions. Never inside an AnimatePresence: the match depends on these buttons. */
export function Panel({ session, view, aiming, onAim, onAct }: PanelProps) {
  const { me, send } = session;
  const { step, stepNo } = view;
  const mine = deciding(view).includes(me);

  // After an answer the buttons rest: a double click must not answer the next question as well.
  const [sent, setSent] = useState<number | null>(null);
  useEffect(() => {
    if (sent === null) return;
    const t = setTimeout(() => setSent(null), sent === stepNo ? 1200 : 350);
    return () => clearTimeout(t);
  }, [sent, stepNo]);
  const busy = sent !== null;
  const once = (act: () => void) => () => {
    setSent(stepNo);
    act();
  };

  let body: ReactNode;
  if (!mine) {
    body = <FeedList entries={session.feed} visible={8} className="cv-feed" />;
  } else if (step.k === "action" && aiming) {
    const targets = view.actions.find((a) => a.action === aiming)?.targets ?? [];
    body = (
      <div className="cv-choices is-aim" data-aiming={aiming}>
        <p className="cv-ask">
          {ACTION_INFO[aiming].icon} {ACTION_INFO[aiming].name}: em quem?
        </p>
        {targets.map((id) => {
          const p = view.players.find((x) => x.id === id)!;
          return (
            <button key={id} type="button" className="cv-btn" disabled={busy} onClick={once(() => onAct(aiming, id))} data-target={id}>
              <span className="cv-btn-text">
                <b>{p.name}</b>
                <small>{p.allies === 1 ? "1 aliado" : `${p.allies} aliados`}</small>
              </span>
              <span className="cv-cost">
                {p.coins}
                <Coin className="h-3.5 w-3.5" />
              </span>
            </button>
          );
        })}
        <button type="button" className="cv-btn is-quiet" onClick={() => onAim(null)} data-aim-cancel="">
          <ArrowLeft className="h-4 w-4" /> <b>Outra ação</b>
        </button>
      </div>
    );
  } else if (step.k === "action") {
    const pick = (action: ActionKind) => {
      const option = view.actions.find((a) => a.action === action);
      const { char, cost, target } = ACTIONS[action];
      const go = () => {
        if (!option) return;
        if (!target) onAct(action, null);
        else if (option.targets.length === 1) onAct(action, option.targets[0]);
        else onAim(action);
      };
      return (
        <Choice
          key={action}
          char={char}
          icon={ACTION_INFO[action].icon}
          title={ACTION_INFO[action].name}
          hint={ACTION_INFO[action].hint}
          cost={cost}
          honesty={honestyOf(view, char)}
          disabled={busy || !option?.enabled}
          onClick={target && (option?.targets.length ?? 0) > 1 ? go : once(go)}
          data={{ "data-action": action }}
        />
      );
    };
    body = (
      <div className="cv-actions">
        <div className="cv-plain">{PLAIN_ACTIONS.map(pick)}</div>
        <div className="cv-chars">{CHAR_ACTIONS.map(pick)}</div>
      </div>
    );
  } else if (step.k === "react" || step.k === "block") {
    const answer = (reply: Parameters<typeof send>[0] & { type: "reply" }) => once(() => send(reply));
    const claim = claimOf(view);
    body = (
      <div className="cv-choices">
        {view.canDoubt && claim && (
          <Choice char={null} icon="☝️" title="Duvido!" hint={`Se for verdade, você perde um aliado`} tone="is-doubt" disabled={busy} onClick={answer({ type: "reply", step: stepNo, reply: { answer: "doubt" } })} data={{ "data-reply": "doubt" }} />
        )}
        {view.blockWith.map((char) => (
          <Choice
            key={char}
            char={char}
            title={`Barrar: ${CHAR_INFO[char].name}`}
            hint={`Dizer que tem ${CHAR_INFO[char].the}`}
            honesty={honestyOf(view, char)}
            disabled={busy}
            onClick={answer({ type: "reply", step: stepNo, reply: { answer: "block", char } })}
            data={{ "data-reply": "block", "data-char": char }}
          />
        ))}
        <Choice char={null} icon="🤷" title="Deixar passar" tone="is-quiet" disabled={busy} onClick={answer({ type: "reply", step: stepNo, reply: { answer: "pass" } })} data={{ "data-reply": "pass" }} />
      </div>
    );
  } else if (step.k === "ransom") {
    body = (
      <div className="cv-choices">
        <Choice char={null} icon="🪙" title={`Pagar ${RANSOM} moedas`} hint="Desvia a boiada" cost={RANSOM} disabled={busy} onClick={once(() => send({ type: "ransom", pay: true }))} data={{ "data-ransom": "pay" }} />
        <Choice char={null} icon="🐂" title="Perder um aliado" hint="Guarda as moedas" tone="is-doubt" disabled={busy} onClick={once(() => send({ type: "ransom", pay: false }))} data={{ "data-ransom": "lose" }} />
      </div>
    );
  } else {
    const leaving = step.k === "lose";
    const cards = leaving || !view.drawn ? view.hand : [...view.hand, view.drawn];
    body = (
      <div className="cv-choices">
        {cards.map((c) => (
          <Choice
            key={c.card}
            char={c.char}
            title={leaving ? `Sai ${CHAR_INFO[c.char].the}` : `Devolver ${CHAR_INFO[c.char].the}`}
            hint={!leaving && c.card === view.drawn?.card ? "Acabou de chegar do baralho" : leaving ? "Fica virado pra todos verem" : "Está com você"}
            disabled={busy}
            onClick={once(() => send(leaving ? { type: "lose", card: c.card } : { type: "give_back", card: c.card }))}
            data={leaving ? { "data-lose": String(c.card) } : { "data-give": String(c.card) }}
          />
        ))}
      </div>
    );
  }

  return (
    <div className={`cv-panel ${mine ? "is-mine" : ""}`} data-panel={mine ? step.k : "wait"}>
      {view.phase === "playing" && <TimeBar deadline={view.deadline} totalMs={stepMs(step)} serverNow={session.serverNow} ticking={mine} className="shrink-0" />}
      {body}
    </div>
  );
}
