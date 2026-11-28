"use client";

import { ThumbsDown } from "lucide-react";
import type { Category } from "@/lib/adedonha/categories";
import type { AdedonhaPlayerView, CellView } from "@/lib/adedonha/engine";

// One review card: a category with each person's answer, the 10/5/0 badge and, on other people's
// answers, the "não vale" toggle with the live count. Read-only in the results (`interactive` off).

interface ReviewCardProps {
  category: Category;
  letter: string;
  players: AdedonhaPlayerView[];
  /** player → this category's cell. */
  cells: Record<string, CellView | undefined>;
  me: string;
  /** The viewer is at the table (spectators can't flag). */
  seated: boolean;
  /** Review open: flags can change. Off in the results. */
  interactive: boolean;
  colorOf: (id: string) => string;
  onFlag?: (playerId: string, on: boolean) => void;
}

/** Why an answer is worth what it is worth (small line under it). */
export function cellNote(cell: CellView, letter: string): string | null {
  if (cell.check === "empty") return "em branco";
  if (cell.check === "letter") return `não começa com ${letter}`;
  if (cell.annulled) return "anulada";
  if (cell.repeated) return "repetida";
  return null;
}

export function ReviewCard({ category, letter, players, cells, me, seated, interactive, colorOf, onFlag }: ReviewCardProps) {
  return (
    <section className="ade-card" data-adedonha-card={category.id}>
      <header className="ade-card-head">
        <h3 className="min-w-0 truncate text-sm font-black text-white" title={category.label}>
          {category.label}
        </h3>
        <span className="shrink-0 rounded-md bg-cyan-500/20 px-1.5 text-xs font-black text-cyan-200">{letter}</span>
      </header>
      {players.map((p) => {
        const cell = cells[p.id] ?? { answer: "", check: "empty", flags: 0, flaggedByMe: false, annulled: false, repeated: false, points: 0 };
        const note = cellNote(cell, letter);
        const canFlag = interactive && seated && p.id !== me && cell.check === "ok";
        const invalid = cell.check !== "ok" || cell.annulled;
        const who = p.id === me ? `${p.name} (você)` : p.name;
        return (
          <div key={p.id} className="ade-row" data-adedonha-answer={`${p.id}:${category.id}`} data-points={cell.points} data-annulled={cell.annulled ? "true" : "false"}>
            <span className="ade-row-who text-[0.68rem] font-bold" style={{ color: colorOf(p.id) }}>
              {who}
            </span>
            <span className="ade-row-answer text-sm font-bold leading-snug">
              {cell.answer ? (
                <span className={invalid ? "text-zinc-500 line-through decoration-red-400/70" : "text-white"}>{cell.answer}</span>
              ) : (
                <span className="text-zinc-600">(vazio)</span>
              )}
              {note && <span className={`ml-1.5 text-[0.65rem] font-semibold no-underline ${cell.annulled ? "text-red-300" : "text-zinc-400"}`}>{note}</span>}
            </span>
            <span className="ade-row-badge">
              <span className="ade-badge" data-points={cell.points} aria-label={`${cell.points} pontos`}>
                {cell.points}
              </span>
            </span>
            <span className="ade-row-flag">
              {canFlag ? (
                <button
                  type="button"
                  className="ade-flag"
                  data-adedonha-flag={`${p.id}:${category.id}`}
                  data-count={cell.flags}
                  aria-pressed={cell.flaggedByMe}
                  aria-label={`${cell.flaggedByMe ? "Tirar o não vale" : "Marcar como não vale"}: ${cell.answer} (${p.name}, ${category.short})`}
                  title={cell.flaggedByMe ? "Você marcou: não vale" : "Não vale"}
                  onClick={() => onFlag?.(p.id, !cell.flaggedByMe)}
                >
                  <ThumbsDown className="h-3.5 w-3.5" />
                  <span className="tabular-nums">{cell.flags}</span>
                </button>
              ) : (
                <span className="ade-flag-count" data-count={cell.flags} aria-label={`${cell.flags} marcaram não vale`}>
                  {cell.flags > 0 && (
                    <>
                      <ThumbsDown className="h-3.5 w-3.5" />
                      <span className="tabular-nums">{cell.flags}</span>
                    </>
                  )}
                </span>
              )}
            </span>
          </div>
        );
      })}
    </section>
  );
}
