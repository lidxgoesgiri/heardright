"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import { Toaster } from "sonner";
import { DICTIONARIES, type Locale } from "@/i18n";
import type { Dictionary } from "@/i18n/en";

type Theme = "light" | "dark";

type AppContextValue = {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: Dictionary;
  theme: Theme;
  setTheme: (next: Theme) => void;
  toggleTheme: () => void;
};

const AppContext = createContext<AppContextValue | null>(null);

const LOCALE_KEY = "hr.locale";
const THEME_KEY = "hr.theme";
const PREFS_EVENT = "hr:prefs-change";

function subscribePrefs(callback: () => void) {
  window.addEventListener(PREFS_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(PREFS_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function readLocaleSnapshot(): Locale {
  try {
    const saved = window.localStorage.getItem(LOCALE_KEY);
    if (saved === "en" || saved === "id") return saved;
  } catch {
    // Ignore storage errors.
  }
  return "en";
}

function readThemeSnapshot(): Theme {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
    if (document.documentElement.classList.contains("dark")) return "dark";
  } catch {
    // Ignore storage errors.
  }
  return "light";
}

export function Providers({ children }: { children: ReactNode }) {
  const locale = useSyncExternalStore(subscribePrefs, readLocaleSnapshot, (): Locale => "en");
  const theme = useSyncExternalStore(subscribePrefs, readThemeSnapshot, (): Theme => "light");

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    if (theme === "dark") document.documentElement.classList.add("dark");
    else document.documentElement.classList.remove("dark");
  }, [theme]);

  const setLocale = useCallback((next: Locale) => {
    try {
      window.localStorage.setItem(LOCALE_KEY, next);
    } catch {
      // Ignore storage errors.
    }
    window.dispatchEvent(new Event(PREFS_EVENT));
  }, []);

  const setTheme = useCallback((next: Theme) => {
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      // Ignore storage errors.
    }
    window.dispatchEvent(new Event(PREFS_EVENT));
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  const value = useMemo<AppContextValue>(
    () => ({
      locale,
      setLocale,
      t: DICTIONARIES[locale],
      theme,
      setTheme,
      toggleTheme,
    }),
    [locale, setLocale, theme, setTheme, toggleTheme],
  );

  return (
    <AppContext.Provider value={value}>
      <MotionConfig reducedMotion="user">
        <TooltipPrimitive.Provider delayDuration={200}>
          {children}
          <Toaster
            position="bottom-right"
            theme={theme}
            toastOptions={{
              className:
                "bg-surface text-ink border border-border-subtle shadow-[var(--shadow-popover)] font-sans text-sm",
            }}
          />
        </TooltipPrimitive.Provider>
      </MotionConfig>
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside Providers");
  return ctx;
}
