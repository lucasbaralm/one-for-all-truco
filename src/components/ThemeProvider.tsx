"use client";

import React, { createContext, useContext, useSyncExternalStore } from "react";
import { resolveTheme, themeById, type Theme } from "@/lib/themes";

// The themes (ids, backgrounds, dark overlays...) live in src/lib/themes.ts. The type
// is still exported from here for whoever already imported `Theme` from this file.
export type { Theme } from "@/lib/themes";

// localStorage key. Do NOT change it: whoever already chose a theme reopens with it.
const STORAGE_KEY = "fodinha_theme";

interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

// The chosen theme lives in localStorage (a system external to React), so it is
// read with useSyncExternalStore: on the server / during hydration the snapshot is `null`
// ("don't know yet") and the provider shows only the dark background, same as the HTML from the
// server; right after, React rereads the saved value, with no setState in an effect.
const listeners = new Set<() => void>();
// Last choice made in this session; it holds even if localStorage is blocked
// (private mode etc.), in which case the theme only lasts until reload.
let sessionTheme: Theme | null = null;

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

function readSaved(): string | null {
  if (sessionTheme) return sessionTheme;
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

// A saved theme that no longer exists (or garbage) falls back to the default theme.
const getSnapshot = (): Theme | null => resolveTheme(readSaved());
const getServerSnapshot = (): Theme | null => null;

function saveTheme(theme: Theme) {
  sessionTheme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // no persistence: the theme only holds until reload.
  }
  listeners.forEach((l) => l());
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const saved = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  if (saved === null) return <div className="min-h-screen bg-zinc-950" />;

  const theme: Theme = saved;
  const def = themeById(theme);

  return (
    <ThemeContext.Provider value={{ theme, setTheme: saveTheme }}>
      <div
        className="min-h-screen flex flex-col transition-all duration-700 bg-cover bg-center relative"
        style={{ backgroundImage: `url(${def.bg})` }}
      >
        <div className={`absolute inset-0 ${def.overlay} pointer-events-none z-0`} />
        <div className="relative z-10 flex-1 flex flex-col">
          {children}
        </div>
      </div>
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) throw new Error("useTheme must be used within a ThemeProvider");
  return context;
}
