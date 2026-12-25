/** Preferências de aparência, guardadas no aparelho. */
export type Theme = "system" | "light" | "dark";

export const THEME_KEY = "fl-theme";
export const RAIL_KEY = "fl-rail";

export const THEME_COLOR = { light: "#e8eaf2", dark: "#0f1016" } as const;

/**
 * Roda dentro de `.fl-new`, antes da primeira pintura: o HTML é estático e não
 * sabe o tema, então sem isto a tela piscaria clara. A mesma regra, para o que
 * muda depois, está em `_ui/prefs.ts`.
 */
export const PREFS_SCRIPT = `(function(){var e=document.currentScript.parentElement,t,r;try{t=localStorage.getItem("${THEME_KEY}");r=localStorage.getItem("${RAIL_KEY}")}catch(_){}e.dataset.theme=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light";if(r==="1")e.dataset.rail=""})()`;
