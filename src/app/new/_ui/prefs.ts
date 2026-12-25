"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import { RAIL_KEY, THEME_COLOR, THEME_KEY, type Theme } from "../_lib/prefs";

const listeners = new Set<() => void>();
const DARK = "(prefers-color-scheme: dark)";

function read(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    // Navegação privada pode negar o acesso; vale o padrão.
    return null;
  }
}

function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {}
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  const media = window.matchMedia(DARK);
  listeners.add(fn);
  // Outra aba mudou a preferência, ou o sistema trocou de tema.
  window.addEventListener("storage", fn);
  media.addEventListener("change", fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", fn);
    media.removeEventListener("change", fn);
  };
}

const themeChoice = (): Theme => {
  const stored = read(THEME_KEY);
  return stored === "light" || stored === "dark" ? stored : "system";
};
const isDark = () => {
  const choice = themeChoice();
  return choice === "system" ? window.matchMedia(DARK).matches : choice === "dark";
};
const isRail = () => read(RAIL_KEY) === "1";

export function useTheme() {
  const theme = useSyncExternalStore<Theme>(subscribe, themeChoice, () => "system");
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  return { theme, dark, setTheme: (next: Theme) => write(THEME_KEY, next) };
}

export function useRail() {
  const rail = useSyncExternalStore(subscribe, isRail, () => false);
  return { rail, toggleRail: () => write(RAIL_KEY, rail ? "0" : "1") };
}

/** Leva as preferências para o HTML quando mudam depois do carregamento. */
export function usePrefsSync() {
  const { dark } = useTheme();
  const { rail } = useRail();
  useLayoutEffect(() => {
    // Lê de novo em vez de usar `dark`: na hidratação ele ainda é o do servidor.
    const theme = isDark() ? "dark" : "light";
    const root = document.querySelector<HTMLElement>(".fl-new");
    if (!root) return;
    root.dataset.theme = theme;
    root.toggleAttribute("data-rail", isRail());
    document
      .querySelectorAll('meta[name="theme-color"]')
      .forEach((meta) => meta.setAttribute("content", THEME_COLOR[theme]));
  }, [dark, rail]);
}
