"use client";

import { Check, Crown, Pencil, WifiOff } from "lucide-react";
import { PlayerAvatar } from "@/components/game/PlayerAvatar";
import { ScoreDelta } from "@/components/game/ScoreDelta";
import { Reactions } from "@/components/roomkit/GameFrame";
import type { RabiscoView } from "@/lib/rabisco/engine";
import { PLACE_LABEL } from "@/lib/rabisco/labels";
import type { FloatingEmoji } from "@/lib/party/usePartyRoom";
import { playerColor } from "@/lib/playerColors";

/** Everybody, in drawing order: who draws now, who already got it and the points. */
export function Scores({ view, me, emojis }: { view: RabiscoView; me: string; emojis: FloatingEmoji[] }) {
  const best = Math.max(...view.players.map((p) => p.score));
  return (
    <ul className="rab-scores" data-rab-scores="">
      {view.players.map((p) => {
        const place = view.solves.findIndex((s) => s.p === p.id) + 1;
        const draws = p.id === view.drawerId && view.phase !== "game_over";
        return (
          <li key={p.id} className={`rab-player ${draws ? "rab-player-draws" : ""} ${place > 0 ? "rab-player-solved" : ""} ${p.connected ? "" : "opacity-50"}`} data-rab-player={p.id} data-score={p.score}>
            <span className="relative shrink-0">
              <PlayerAvatar avatarUrl={p.avatarUrl} name={p.name} className="rab-avatar" />
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-[#fbf3df]" style={{ background: playerColor(view.players, p.id) }} />
            </span>
            <span className="rab-player-text">
              <span className="flex min-w-0 items-center gap-1">
                <span className="truncate">{p.id === me ? "Você" : p.name}</span>
                {best > 0 && p.score === best && <Crown className="rab-crown h-3 w-3 shrink-0 text-amber-600" aria-label="na frente" />}
              </span>
              <span className="rab-points">
                <ScoreDelta value={p.score} tone="good" /> <small>pts</small>
              </span>
            </span>
            {!p.connected ? <WifiOff className="rab-badge text-red-700" aria-label="caiu" /> : draws ? <Pencil className="rab-badge text-orange-700" aria-label="desenhando" /> : place > 0 ? (
              <span className="rab-badge-solved" aria-label={`acertou em ${PLACE_LABEL(place)}`}><Check className="h-3 w-3" />{PLACE_LABEL(place)}</span>
            ) : null}
            <Reactions session={{ emojis }} of={p.id} />
          </li>
        );
      })}
    </ul>
  );
}
