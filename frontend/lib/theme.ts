// Colour mode: follow the device (the default), or force light or dark. The choice is kept in localStorage and
// applied as a .light / .dark class on <html>, which the tokens in app/globals.css already honour.

export type ThemeChoice = "system" | "light" | "dark";

export const THEME_CHOICES: ThemeChoice[] = ["system", "light", "dark"];
export const THEME_STORAGE_KEY = "theme";

export function isThemeChoice(value: unknown): value is ThemeChoice {
  return value === "system" || value === "light" || value === "dark";
}

/** Set (or clear, for "system") the forcing class on <html>. */
export function applyTheme(choice: ThemeChoice, root: HTMLElement = document.documentElement): void {
  root.classList.remove("light", "dark");
  if (choice !== "system") root.classList.add(choice);
}

/**
 * Runs in <head> before first paint (see app/layout.tsx), so a saved choice never flashes the other mode. Kept in
 * step with applyTheme by hand: it can't import anything.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="light"||t==="dark")document.documentElement.classList.add(t)}catch(e){}})()`;
