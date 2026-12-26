"use client";

import { useEffect, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { GAMES } from "@/lib/games";
import { moveErrorLabel, moveNotice } from "@/lib/party/moveNotice";

const SHOW_MS = 4000;

/** "Fulano trocou o jogo: agora é Uno!" In the root layout, because it starts in one room
 *  and ends in another. At the top: the button that starts the match is at the bottom of every lobby. */
export function MoveNotice() {
  const notice = useSyncExternalStore(moveNotice.subscribe, moveNotice.get, () => null);
  const id = notice?.id;

  useEffect(() => {
    if (id === undefined) return;
    const timer = setTimeout(() => moveNotice.hide(id), SHOW_MS);
    return () => clearTimeout(timer);
  }, [id]);

  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[90] flex justify-center px-4" aria-live="polite">
      <AnimatePresence mode="wait">
        {notice && (
          <motion.div
            key={notice.id}
            data-move-notice={notice.kind}
            initial={{ y: -30, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -20, opacity: 0 }}
            className="max-w-sm rounded-2xl border bg-zinc-900 px-4 py-3 text-center text-sm font-bold text-white shadow-2xl"
            style={{ borderColor: notice.kind === "moved" ? GAMES[notice.game].accent : "#f87171" }}
          >
            {notice.kind === "failed"
              ? moveErrorLabel(notice.error)
              : notice.mine
                ? `${GAMES[notice.game].emoji} Pronto! A sala agora é de ${GAMES[notice.game].label}.`
                : `${GAMES[notice.game].emoji} ${notice.by} trocou o jogo: agora é ${GAMES[notice.game].label}!`}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
