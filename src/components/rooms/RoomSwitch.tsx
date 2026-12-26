"use client";

import { ReactNode, createContext, useContext, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Eye, Gamepad2, Loader2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GAMES, GAME_IDS, type Game, seatsLabel, watchersIn } from "@/lib/games";
import { moveNotice } from "@/lib/party/moveNotice";

// "Trocar de jogo": the host takes everybody in the room to another game (party/room-link.ts does the moving). Each
// <Game>Room wraps its screens in <RoomSwitch>; <ChangeGameButton> then works anywhere inside it (lobby, header of
// the match, end panel) and draws nothing for whoever is not the host.

interface RoomSwitchContext {
  open: () => void;
}
const Context = createContext<RoomSwitchContext | null>(null);

interface RoomSwitchProps {
  game: Game;
  me: string;
  /** What every game's view has in common. null = not connected yet. */
  view: { phase: string; hostId: string | null; players: { id: string; bot?: unknown }[] } | null;
  /** The session's `send` (each game types its own messages; the room understands change_game in all of them). */
  send: (message: never) => void;
  children: ReactNode;
}

export function RoomSwitch({ game, me, view, send, children }: RoomSwitchProps) {
  const [isOpen, setOpen] = useState(false);
  const isHost = !!view && view.hostId === me;
  const people = view ? view.players.filter((p) => !p.bot && !p.id.startsWith("bot:")).length : 0;

  return (
    <Context.Provider value={isHost ? { open: () => setOpen(true) } : null}>
      {children}
      <AnimatePresence>
        {isOpen && isHost && (
          <ChangeGameDialog
            current={game}
            people={people}
            matchOn={!!view && view.phase !== "lobby" && view.phase !== "game_over"}
            onClose={() => setOpen(false)}
            onPick={(target) => (send as (message: object) => void)({ type: "change_game", game: target })}
          />
        )}
      </AnimatePresence>
    </Context.Provider>
  );
}

const BUTTON = {
  /** Next to "Copiar link" and "Sair". */
  lobby: "gap-1.5 bg-black/50 text-white hover:bg-black/70",
  /** Icon in the header of a match. */
  header: "flex h-8 w-8 items-center justify-center rounded-lg bg-black/50 text-white hover:bg-black/70",
  /** In the end of match panel. */
  panel: "h-10 w-full",
};

export function ChangeGameButton({ variant, className, iconClassName = "h-4 w-4" }: { variant: keyof typeof BUTTON; className?: string; iconClassName?: string }) {
  const ctx = useContext(Context);
  if (!ctx) return null;
  if (variant === "header") {
    return (
      <button type="button" onClick={ctx.open} aria-label="Trocar de jogo" title="Trocar de jogo" className={className ?? BUTTON.header} data-change-game="header">
        <Gamepad2 className={iconClassName} />
      </button>
    );
  }
  return (
    <Button onClick={ctx.open} variant="secondary" size={variant === "lobby" ? "sm" : "default"} className={className ?? BUTTON[variant]} data-change-game={variant}>
      <Gamepad2 className={variant === "lobby" ? "h-3.5 w-3.5" : iconClassName} /> Trocar de jogo
    </Button>
  );
}

function ChangeGameDialog({
  current,
  people,
  matchOn,
  onClose,
  onPick,
}: {
  current: Game;
  people: number;
  matchOn: boolean;
  onClose: () => void;
  onPick: (game: Game) => void;
}) {
  const [target, setTarget] = useState<Game | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // The room answers with a notice either way; when it says no, the dialog is usable again.
  useEffect(() => moveNotice.subscribe(() => moveNotice.get()?.kind === "failed" && setSending(false)), []);

  const watching = target ? watchersIn(target, people) : 0;

  return (
    <motion.div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-3"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      onClick={onClose}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Trocar de jogo"
        data-change-dialog=""
        className="flex max-h-full w-full max-w-lg flex-col rounded-2xl border border-zinc-700 bg-zinc-900 p-4 shadow-2xl sm:p-5"
        initial={{ scale: 0.92 }}
        animate={{ scale: 1 }}
        onClick={(e) => e.stopPropagation()}
      >
        <p className="flex items-center gap-2 text-lg font-black text-white">
          <Gamepad2 className="h-5 w-5" /> Trocar de jogo
        </p>
        <p className="text-sm text-zinc-400">
          {people > 1 ? "Todo mundo da sala vai junto, e você continua sendo o host." : "Você vai pra uma sala do outro jogo e continua sendo o host."}
        </p>

        <div className="my-3 grid min-h-0 flex-1 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
          {GAME_IDS.filter((g) => g !== current).map((g) => {
            const chosen = g === target;
            return (
              <button
                key={g}
                type="button"
                onClick={() => setTarget(g)}
                aria-pressed={chosen}
                data-change-to={g}
                className={`flex min-w-0 flex-col items-start rounded-xl border px-3 py-2 text-left transition-colors ${chosen ? "text-white" : "border-white/10 bg-black/40 text-zinc-200 hover:bg-white/10"}`}
                style={chosen ? { borderColor: GAMES[g].accent, background: `${GAMES[g].accent}40` } : undefined}
              >
                <span className="flex w-full items-center gap-1.5 text-sm font-bold leading-tight">
                  <span aria-hidden>{GAMES[g].emoji}</span>
                  <span className="min-w-0">{GAMES[g].label}</span>
                </span>
                <span className="mt-0.5 flex items-center gap-1 text-[0.7rem] text-zinc-400">
                  <Users className="h-3 w-3 shrink-0" /> {seatsLabel(g)}
                </span>
              </button>
            );
          })}
        </div>

        {(matchOn || watching > 0) && (
          <div className="mb-3 space-y-1 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200">
            {matchOn && <p data-change-warning="match">A partida atual acaba aqui, sem vencedor.</p>}
            {target && watching > 0 && (
              <p className="flex items-center gap-1.5" data-change-warning="seats">
                <Eye className="h-3.5 w-3.5 shrink-0" />
                {GAMES[target].label} tem {GAMES[target].max} vagas: {watching === 1 ? "1 pessoa vai só assistir." : `${watching} pessoas vão só assistir.`}
              </p>
            )}
          </div>
        )}

        <div className="flex gap-2">
          <Button variant="secondary" className="h-11 flex-1" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            className="h-11 min-w-0 flex-[2] bg-white font-bold text-black hover:bg-zinc-200"
            disabled={!target || sending}
            data-change-confirm=""
            onClick={() => {
              if (!target) return;
              setSending(true);
              onPick(target);
            }}
          >
            {sending && <Loader2 className="h-4 w-4 animate-spin" />}
            <span className="truncate">{target ? `Trocar pra ${GAMES[target].label}` : "Escolha o jogo"}</span>
          </Button>
        </div>
      </motion.div>
    </motion.div>
  );
}
