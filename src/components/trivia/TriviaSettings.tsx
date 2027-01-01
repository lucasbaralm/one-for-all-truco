"use client";

import { Choice } from "@/components/roomkit/SeatLobby";
import { COUNT_CHOICES, SECONDS_CHOICES, THEME, THEMES, type ThemeId } from "@/lib/trivia/config";
import type { TriviaSettings as Settings } from "@/lib/trivia/setup";

const COUNTS = COUNT_CHOICES.map((n) => ({ value: n as number, label: String(n) }));
const SECONDS = SECONDS_CHOICES.map((n) => ({ value: n as number, label: `${n} s` }));

/** Any group of themes, at least one. Without `onChange` it only shows the chosen ones. */
export function ThemePicker({ value, onChange }: { value: readonly ThemeId[]; onChange?: (themes: ThemeId[]) => void }) {
  const all = value.length === THEMES.length;
  return (
    <div className="space-y-1.5" data-themes={value.join(".")}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">Temas</p>
        {onChange && !all && (
          <button type="button" onClick={() => onChange([...THEMES])} className="text-xs font-bold text-violet-300 underline-offset-2 hover:underline" data-theme-all="">
            Marcar todos
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {THEMES.filter((t) => onChange || value.includes(t)).map((t) => {
          const on = value.includes(t);
          const { label, emoji, color } = THEME[t];
          return (
            <button
              key={t}
              type="button"
              // the last one can't be taken off
              disabled={!onChange || (on && value.length === 1)}
              onClick={() => onChange?.(on ? value.filter((x) => x !== t) : THEMES.filter((x) => x === t || value.includes(x)))}
              aria-pressed={on}
              data-theme={t}
              className={`min-h-9 rounded-xl border px-2.5 py-1 text-sm font-bold transition-colors ${on ? "text-white" : "border-zinc-700 bg-black/30 text-zinc-500 hover:border-zinc-500"}`}
              style={on ? { borderColor: color, background: `color-mix(in srgb, ${color} 28%, #18181b)` } : undefined}
            >
              <span className={on ? "" : "opacity-50 grayscale"}>{emoji}</span> {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function TriviaSettings({ value, onChange }: { value: Settings; onChange?: (change: Partial<Settings>) => void }) {
  return (
    <>
      <ThemePicker value={value.themes} onChange={onChange && ((themes) => onChange({ themes }))} />
      <Choice label="Perguntas" options={COUNTS} value={value.count} onChange={onChange && ((count: number) => onChange({ count }))} />
      <Choice label="Tempo pra responder" options={SECONDS} value={value.seconds} onChange={onChange && ((seconds: number) => onChange({ seconds }))} />
    </>
  );
}
