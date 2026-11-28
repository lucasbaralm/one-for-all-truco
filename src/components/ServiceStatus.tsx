"use client";

import { ReactNode, createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Loader2, RefreshCw, TriangleAlert } from "lucide-react";
import { ServiceHealth, WakePhase, checkParty, checkSupabase, elapsedLabel, requestSupabaseWake, wakePhase } from "@/lib/services";

const RECHECK_MS = 15_000;
/** While Supabase is coming back, check more often so the screen notices right away. */
const RECHECK_WAKING_MS = 5_000;
/** Ask the Worker about the restore at most this often (it throttles the real API calls on its side too). */
const WAKE_ASK_MS = 10_000;
/** How long the "Supabase voltou" confirmation stays up. */
const WOKE_NOTICE_MS = 6_000;

export interface WakeState {
  phase: WakePhase;
  /** When this screen started waiting (for the elapsed time). */
  since: number;
}

/**
 * State of the room server (PartyServer Worker) and of Supabase, checked when the
 * screen opens, from time to time, and when the tab regains focus / the network comes back.
 * When Supabase is down it also asks the Worker to restore a paused project and tracks the progress.
 * `enabled = false` checks nothing (when a provider already exists checking for everyone).
 */
function useServicePoller(enabled = true) {
  const [party, setParty] = useState<ServiceHealth>("checking");
  const [supabase, setSupabase] = useState<ServiceHealth>("checking");
  const [rechecking, setRechecking] = useState(false);
  const [wake, setWake] = useState<WakeState | null>(null);
  const [justWoke, setJustWoke] = useState(false);
  const alive = useRef(true);
  const wakeRef = useRef<WakeState | null>(null);
  const lastWakeAsk = useRef(Number.NEGATIVE_INFINITY);

  const updateWake = useCallback((next: WakeState | null) => {
    wakeRef.current = next;
    setWake(next);
  }, []);

  const recheck = useCallback(async () => {
    setRechecking(true);
    const [pk, sb] = await Promise.all([checkParty(), checkSupabase()]);
    if (!alive.current) return;
    setParty(pk ? "ok" : "down");
    setSupabase(sb ? "ok" : "down");
    setRechecking(false);
    if (sb) {
      // Back: say so for a moment if this screen was waiting for it.
      if (wakeRef.current && wakeRef.current.phase !== "unavailable") setJustWoke(true);
      if (wakeRef.current) updateWake(null);
      return;
    }
    // Supabase down and the Worker up: ask it to restore the project (a paused one comes back in a few minutes).
    if (!pk || Date.now() - lastWakeAsk.current < WAKE_ASK_MS) return;
    lastWakeAsk.current = Date.now();
    const phase = wakePhase(await requestSupabaseWake());
    if (!alive.current) return;
    const cur = wakeRef.current;
    // A failed ask while already waiting keeps the progress on screen (no flicker); otherwise follow the answer.
    if (phase === "unavailable" && cur && cur.phase !== "unavailable") return;
    updateWake({ phase, since: cur && cur.phase !== "unavailable" ? cur.since : Date.now() });
  }, [updateWake]);

  const waiting = wake !== null && wake.phase !== "unavailable";
  useEffect(() => {
    if (!enabled) return;
    alive.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs with external services (network)
    void recheck();
    const timer = setInterval(recheck, waiting ? RECHECK_WAKING_MS : RECHECK_MS);
    window.addEventListener("focus", recheck);
    window.addEventListener("online", recheck);
    return () => {
      alive.current = false;
      clearInterval(timer);
      window.removeEventListener("focus", recheck);
      window.removeEventListener("online", recheck);
    };
  }, [recheck, enabled, waiting]);

  useEffect(() => {
    if (!justWoke) return;
    const t = setTimeout(() => setJustWoke(false), WOKE_NOTICE_MS);
    return () => clearTimeout(t);
  }, [justWoke]);

  return { party, supabase, recheck, rechecking, wake, justWoke };
}

/** Indeterminate progress bar plus how long this screen has been waiting for Supabase. */
export function WakeProgress({ since, tone = "amber" }: { since: number; tone?: "amber" | "zinc" }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const label = elapsedLabel(now - since);
  return (
    <div className="w-full space-y-1" data-supabase-waking="">
      <div
        className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/10"
        role="progressbar"
        aria-label="Religando o Supabase"
        aria-valuetext={`Esperando há ${label}`}
      >
        <motion.div
          className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-amber-400"
          animate={{ x: ["-100%", "300%"] }}
          transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
        />
      </div>
      <p className={`text-[0.7rem] tabular-nums ${tone === "amber" ? "text-amber-100/70" : "text-zinc-500"}`}>Esperando há {label}</p>
    </div>
  );
}

export const SUPABASE_WAKING_TITLE = "Religando o Supabase";
export const SUPABASE_WAKING_DETAIL =
  "O projeto estava pausado por falta de uso e já pedimos pra ele voltar. Costuma levar alguns minutos, e esta tela confere sozinha.";
export const SUPABASE_PAUSING_TITLE = "O Supabase está pausando";
export const SUPABASE_PAUSING_DETAIL = "Ele está terminando de pausar por falta de uso. Assim que acabar, pedimos pra religar sozinho.";

type ServiceStatusValue = ReturnType<typeof useServicePoller>;
const StatusContext = createContext<ServiceStatusValue | null>(null);

/** Checks the services ONCE for everything below (the top warning and the menu cards use the same result). */
export function ServiceStatusProvider({ children }: { children: ReactNode }) {
  const value = useServicePoller(true);
  return <StatusContext.Provider value={value}>{children}</StatusContext.Provider>;
}

/** Services state: the provider's, if any; otherwise it checks on its own. */
export function useServiceStatus() {
  const shared = useContext(StatusContext);
  const own = useServicePoller(!shared);
  return shared ?? own;
}

export const PARTY_DOWN_TITLE = "Servidor de jogo fora do ar";
export const SUPABASE_DOWN_TITLE = "Supabase não está respondendo";

const isDev = process.env.NODE_ENV !== "production";

/**
 * Warning at the top of the home screen (login and game menu) when the game server or
 * Supabase are down. It goes away by itself when they come back.
 */
export function ServiceStatusBanner() {
  const { party, supabase, recheck, rechecking, wake, justWoke } = useServiceStatus();
  const problems: { key: string; title: string; detail: string; since?: number }[] = [];
  if (party === "down") {
    problems.push({
      key: "party",
      title: PARTY_DOWN_TITLE,
      detail: isDev
        ? "Salas online e partidas contra bots não vão conectar. Rode `npm run party:dev` no terminal."
        : "Salas online e partidas contra bots não vão conectar até ele voltar.",
    });
  }
  const waking = supabase === "down" && wake !== null && wake.phase !== "unavailable";
  if (supabase === "down") {
    if (waking && wake.phase === "waking") problems.push({ key: "supabase", title: SUPABASE_WAKING_TITLE, detail: SUPABASE_WAKING_DETAIL, since: wake.since });
    else if (waking) problems.push({ key: "supabase", title: SUPABASE_PAUSING_TITLE, detail: SUPABASE_PAUSING_DETAIL, since: wake.since });
    else
      problems.push({
        key: "supabase",
        title: SUPABASE_DOWN_TITLE,
        detail: "Login, foto de perfil e histórico de partidas podem falhar, e o servidor de jogo não consegue validar quem é você.",
      });
  }
  const back = justWoke && supabase === "ok" && problems.length === 0;

  // In the page flow (not floating): the warning pushes the content down
  // instead of covering the title; the top margin on mobile keeps the theme button free.
  return (
    <AnimatePresence>
      {back && (
        <div key="service-back" className="relative z-20 mx-auto mb-3 mt-12 w-[min(92vw,30rem)] shrink-0 sm:mt-3">
          <motion.div
            role="status"
            data-supabase-back=""
            className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/40 bg-emerald-950/90 p-3 text-emerald-50 shadow-2xl backdrop-blur-md"
            initial={{ y: -16, opacity: 0, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -16, opacity: 0 }}
          >
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
            <p className="text-sm font-black">O Supabase voltou! Já dá pra entrar e jogar.</p>
          </motion.div>
        </div>
      )}
      {problems.length > 0 && (
        <div key="service-banner" className="relative z-20 mx-auto mb-3 mt-12 w-[min(92vw,30rem)] shrink-0 sm:mt-3">
          <motion.div
            role="alert"
            className="rounded-2xl border border-amber-500/40 bg-amber-950/90 p-3 text-amber-50 shadow-2xl backdrop-blur-md"
            initial={{ y: -16, opacity: 0, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -16, opacity: 0 }}
          >
            <div className="flex items-start gap-2.5">
              {waking ? (
                <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-amber-400" />
              ) : (
                <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              )}
              <div className="min-w-0 flex-1 space-y-2">
                {problems.map((p) => (
                  <div key={p.key} className="space-y-1.5">
                    <div>
                      <p className="text-sm font-black">{p.title}</p>
                      <p className="text-xs text-amber-100/80">{p.detail}</p>
                    </div>
                    {p.since !== undefined && <WakeProgress since={p.since} />}
                  </div>
                ))}
              </div>
              <button
                onClick={recheck}
                disabled={rechecking}
                aria-label="Verificar de novo"
                title="Verificar de novo"
                className="shrink-0 rounded-lg p-1.5 text-amber-200 hover:bg-white/10 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${rechecking ? "animate-spin" : ""}`} />
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
