"use client";

import { Check, Flag } from "lucide-react";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";
import type { AdedonhaView } from "@/lib/adedonha/engine";
import { TIMING } from "@/lib/adedonha/timing";
import { LetterTile } from "./LetterTile";
import { ReviewCard } from "./ReviewCard";
import { TimerBar } from "./TimerBar";
import { sfx } from "./sfx";
import type { AdedonhaSession } from "./useAdedonhaSession";

// The review ("conferência") and the round results: one card per category with everybody's answers.
// Review: "não vale" toggles and the Pronto bar (the host can end it). Results: the round's points
// per person on top and the cards read-only, until the next draw.

interface ReviewPanelProps {
  session: AdedonhaSession;
  view: AdedonhaView;
  seated: boolean;
  colorOf: (id: string) => string;
}

export function ReviewPanel({ session, view, seated, colorOf }: ReviewPanelProps) {
  const { me, send } = session;
  const review = view.phase === "review";
  const board = view.board ?? {};
  const letter = view.letter ?? "?";
  const round = view.roundNo;
  const isHost = view.hostId === me;
  const mine = view.players.find((p) => p.id === me);
  const connected = view.players.filter((p) => p.connected);
  const readyCount = connected.filter((p) => p.ready).length;
  const points = view.roundPoints ?? {};
  const ranking = [...view.players].sort((a, b) => (points[b.id] ?? 0) - (points[a.id] ?? 0));
  const last = view.roundNo >= view.rounds;

  const flag = (playerId: string, categoryId: string, on: boolean) => {
    sfx.unlock();
    sfx.flag(on);
    send({ type: "flag", round, playerId, categoryId, on });
  };
  const toggleReady = () => {
    sfx.unlock();
    const next = !mine?.ready;
    if (next) sfx.ready();
    send({ type: "ready", round, ready: next });
  };

  return (
    <div className="ade-main" {...(review ? { "data-adedonha-review": "" } : { "data-adedonha-results": "" })}>
      <div className="ade-top">
        <LetterTile letter={view.letter} drawing={false} pool="" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="truncate text-xs font-black uppercase tracking-widest text-zinc-400">
            {review ? `Conferência · rodada ${round}/${view.rounds}` : `Resultado · rodada ${round}/${view.rounds}`}
          </p>
          {review ? (
            <TimerBar deadline={view.deadline} serverNow={session.serverNow} totalMs={TIMING.REVIEW_MS} phaseKey={`r-${view.gameNumber}-${round}`} />
          ) : view.phase === "results" ? (
            <TimerBar
              deadline={view.deadline}
              serverNow={session.serverNow}
              totalMs={TIMING.RESULTS_MS}
              phaseKey={`p-${view.gameNumber}-${round}`}
              label={last ? "Fim da partida em" : "Próxima rodada em"}
            />
          ) : (
            <p className="text-sm font-black text-yellow-300">Fim da partida</p>
          )}
        </div>
      </div>

      <div className="ade-scroll">
        {!review && (
          <ol className="mb-2 flex flex-wrap gap-1.5" aria-label="Pontos da rodada">
            {ranking.map((p) => (
              <li
                key={p.id}
                className="flex items-center gap-1.5 rounded-full border bg-black/60 py-0.5 pl-1 pr-2.5 text-sm font-bold text-white"
                style={{ borderColor: colorOf(p.id) }}
                data-adedonha-round-points={p.id}
                data-points={points[p.id] ?? 0}
              >
                <PlayerAvatar avatarUrl={p.avatarUrl} name={p.name} className="h-5 w-5 text-[0.55rem]" />
                <span className="max-w-[8rem] truncate">{p.id === me ? "Você" : p.name}</span>
                <span className="font-black tabular-nums text-emerald-300">+{points[p.id] ?? 0}</span>
              </li>
            ))}
          </ol>
        )}
        {review && (
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-zinc-400">
            <Flag className="h-3.5 w-3.5 shrink-0" /> Marque o que não vale: a resposta cai com mais da metade dos outros jogadores marcando.
          </p>
        )}
        <div className="ade-cards">
          {view.categories.map((c) => (
            <ReviewCard
              key={c.id}
              category={c}
              letter={letter}
              players={view.players}
              cells={Object.fromEntries(view.players.map((p) => [p.id, board[p.id]?.[c.id]]))}
              me={me}
              seated={seated}
              interactive={review}
              colorOf={colorOf}
              onFlag={(playerId, on) => flag(playerId, c.id, on)}
            />
          ))}
        </div>
      </div>

      {review && (
        <div className="ade-bottom">
          {seated && (
            <button
              type="button"
              onClick={toggleReady}
              data-adedonha-ready=""
              aria-pressed={!!mine?.ready}
              className={`flex h-12 items-center gap-2 rounded-xl px-5 text-lg font-black transition-colors ${mine?.ready ? "bg-emerald-600 text-white hover:bg-emerald-500" : "bg-white text-black hover:bg-zinc-200"}`}
            >
              <Check className="h-5 w-5" /> {mine?.ready ? "Pronto!" : "Pronto"}
              <span className="text-sm font-bold opacity-75">
                ({readyCount}/{connected.length})
              </span>
            </button>
          )}
          <ul className="ade-ready-list flex-wrap items-center justify-center gap-1" aria-label="Quem está pronto">
            {view.players.map((p) => (
              <li
                key={p.id}
                className={`relative rounded-full ${p.ready ? "ring-2 ring-emerald-400" : "opacity-45"}`}
                title={`${p.name}: ${p.ready ? "pronto" : p.connected ? "conferindo" : "desconectado"}`}
                data-ready={p.ready ? "true" : "false"}
              >
                <PlayerAvatar avatarUrl={p.avatarUrl} name={p.name} className="h-7 w-7 text-[0.6rem]" />
              </li>
            ))}
          </ul>
          {isHost && (
            <button
              type="button"
              onClick={() => send({ type: "end_review", round })}
              data-adedonha-end-review=""
              title="Encerrar a conferência agora"
              className="h-10 rounded-xl bg-black/50 px-3 text-sm font-bold text-zinc-200 hover:bg-black/70"
            >
              Encerrar<span className="hidden sm:inline"> conferência</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
