"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { SendHorizonal } from "lucide-react";
import { MAX_GUESS_CHARS, type RabiscoView } from "@/lib/rabisco/engine";
import { TIMING } from "@/lib/rabisco/timing";
import { playerColor } from "@/lib/playerColors";

/** What was tried in this drawing, the newest first (next to the field on a phone). */
export function GuessList({ view, me }: { view: RabiscoView; me: string }) {
  const nameOf = (id: string) => (id === me ? "Você" : (view.players.find((p) => p.id === id)?.name ?? "Alguém"));
  return (
    <section className="rab-guesses" aria-label="Chutes" data-rab-guesses="">
      <ol>
        {view.guesses.length === 0 && <li className="rab-empty">{view.phase === "picking" ? "Lápis na mão..." : "Os chutes aparecem aqui."}</li>}
        {[...view.guesses].reverse().map((g) => (
          <motion.li key={`${view.turnNo}-${g.n}`} initial={{ x: -12, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ duration: 0.16 }} className={`rab-guess rab-guess-${g.result}`} data-rab-guess={g.result} data-by={g.by}>
            <b style={{ color: playerColor(view.players, g.by) }}>{nameOf(g.by)}</b>
            <span className="min-w-0 break-words">{g.result === "right" ? `acertou!${g.text ? ` (${g.text})` : ""}` : g.text}</span>
            {g.result === "close" && <em>quase!</em>}
          </motion.li>
        ))}
      </ol>
    </section>
  );
}

/** The field of whoever guesses. It stays on the page the whole match and keeps the focus from one drawing to the next. */
export function GuessField({ view, me, onGuess }: { view: RabiscoView; me: string; onGuess: (text: string) => void }) {
  const [text, setText] = useState("");
  const [shake, setShake] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const sentAt = useRef(0);
  const solved = view.solves.some((s) => s.p === me);
  const open = view.phase === "drawing" && !solved;

  // With a mouse, typing works right away. On a phone the keyboard only opens when the person touches the field.
  useEffect(() => {
    if (open && window.matchMedia("(hover: hover) and (pointer: fine)").matches) input.current?.focus({ preventScroll: true });
  }, [open, view.turnNo]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const guess = text.trim();
    if (!open || !guess) return;
    // The server takes one guess every half second: the text stays, one more Enter sends it.
    if (Date.now() - sentAt.current < TIMING.GUESS_COOLDOWN_MS) {
      setShake((n) => n + 1);
      return;
    }
    sentAt.current = Date.now();
    onGuess(guess);
    setText("");
    input.current?.focus({ preventScroll: true });
  };

  const placeholder = open ? "Seu chute" : solved && view.phase === "drawing" ? "Você acertou! Espere os outros" : view.phase === "picking" ? "Já já começa..." : "Aí vem o próximo desenho";
  return (
    <motion.form key={shake} animate={shake > 0 ? { x: [0, -6, 6, -3, 0] } : undefined} transition={{ duration: 0.25 }} onSubmit={submit} className="rab-field">
      <input
        ref={input}
        value={text}
        onChange={(e) => setText(e.target.value)}
        readOnly={!open}
        maxLength={MAX_GUESS_CHARS}
        placeholder={placeholder}
        aria-label="Seu chute"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="send"
        data-rab-input=""
      />
      <button type="submit" aria-label="Chutar" disabled={!open || !text.trim()} data-rab-send="">
        <SendHorizonal className="h-5 w-5" />
      </button>
    </motion.form>
  );
}
