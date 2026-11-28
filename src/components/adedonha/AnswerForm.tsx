"use client";

import type { FocusEvent, KeyboardEvent } from "react";
import { AlertTriangle, Check } from "lucide-react";
import { Category, MAX_ANSWER_CHARS, checkAnswer, isFilled } from "@/lib/adedonha/categories";

// The writing form: one large input per category. Enter goes to the next field (the last one
// closes the keyboard). Each field shows a check mark when it starts with the round's letter and a
// warning when it doesn't. The form only reports changes; sending (debounced) is the parent's job.

export type FieldCheck = "ok" | "letter" | "empty";

/** What the field mark shows: nothing while empty (or before the letter shows up). */
export function fieldCheck(value: string | undefined, letter: string | null): FieldCheck {
  if (!letter || !isFilled(value)) return "empty";
  const check = checkAnswer(value, letter);
  return check === "ok" ? "ok" : "letter";
}

interface AnswerFormProps {
  categories: Category[];
  /** The round's letter (null while drawing: the fields wait). */
  letter: string | null;
  values: Record<string, string>;
  /** Inputs locked (draw, STOP, time up). */
  locked: boolean;
  onChange: (categoryId: string, value: string) => void;
  onBlur?: (categoryId: string) => void;
  /** A field got focus (the parent keeps it above the on-screen keyboard). */
  onFocusField?: (el: HTMLInputElement) => void;
}

function focusNext(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const form = e.currentTarget.form;
  const inputs = form ? [...form.querySelectorAll<HTMLInputElement>("input[data-adedonha-input]")] : [];
  const next = inputs[inputs.indexOf(e.currentTarget) + 1];
  if (next) next.focus();
  else e.currentTarget.blur();
}

export function AnswerForm({ categories, letter, values, locked, onChange, onBlur, onFocusField }: AnswerFormProps) {
  const last = categories.length - 1;
  return (
    <form className="ade-form" data-adedonha-form="" onSubmit={(e) => e.preventDefault()} autoComplete="off">
      {categories.map((c, i) => {
        const value = values[c.id] ?? "";
        const check = fieldCheck(value, letter);
        const hint = check === "letter" ? `Não começa com ${letter}` : check === "ok" ? `Começa com ${letter}` : undefined;
        return (
          <label key={c.id} className="ade-field" data-check={check}>
            <span className="ade-field-label" title={c.label}>
              {c.label}
            </span>
            <span className="ade-field-box">
              <input
                className="ade-field-input"
                data-adedonha-input={c.id}
                value={value}
                maxLength={MAX_ANSWER_CHARS}
                disabled={locked}
                placeholder={letter ? `${letter}…` : "…"}
                aria-label={c.label}
                aria-invalid={check === "letter" ? true : undefined}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="words"
                spellCheck={false}
                enterKeyHint={i === last ? "done" : "next"}
                onChange={(e) => onChange(c.id, e.target.value)}
                onKeyDown={focusNext}
                onBlur={() => onBlur?.(c.id)}
                onFocus={(e: FocusEvent<HTMLInputElement>) => onFocusField?.(e.currentTarget)}
              />
              <span className="ade-field-mark" aria-hidden={hint ? undefined : true} title={hint}>
                {check === "ok" && <Check className="h-5 w-5 text-emerald-400" aria-label={hint} />}
                {check === "letter" && <AlertTriangle className="h-5 w-5 text-amber-400" aria-label={hint} />}
              </span>
            </span>
          </label>
        );
      })}
    </form>
  );
}

interface StopButtonProps {
  filled: number;
  total: number;
  /** Writing is open (not drawing, not after STOP). */
  open: boolean;
  onStop: () => void;
}

/** The big red STOP: only enabled with every field filled. */
export function StopButton({ filled, total, open, onStop }: StopButtonProps) {
  const ready = open && filled >= total && total > 0;
  return (
    <button
      type="button"
      onClick={onStop}
      disabled={!ready}
      data-adedonha-stop=""
      data-ready={ready ? "true" : "false"}
      className={`flex h-14 w-full max-w-md items-center justify-center gap-2 rounded-2xl border-b-4 text-2xl font-black italic tracking-wide transition-transform ${
        ready ? "border-red-800 bg-red-600 text-white shadow-lg shadow-red-900/40 hover:bg-red-500 active:translate-y-0.5" : "cursor-default border-zinc-800 bg-zinc-800/80 text-zinc-500"
      }`}
    >
      {ready ? (
        "STOP!"
      ) : (
        <span className="text-sm font-bold not-italic">
          {open ? `Preencha tudo pra gritar STOP (${filled}/${total})` : "STOP"}
        </span>
      )}
    </button>
  );
}
