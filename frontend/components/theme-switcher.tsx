"use client";

import { useId, useSyncExternalStore } from "react";

import { MoonIcon, SunIcon } from "@/components/icons";
import { applyTheme, DARK_QUERY, isThemeChoice, THEME_STORAGE_KEY, type ThemeChoice } from "@/lib/theme";

type Mode = Exclude<ThemeChoice, "system">;

const OPTIONS: { value: Mode; label: string; Icon: typeof SunIcon }[] = [
  { value: "light", label: "Light", Icon: SunIcon },
  { value: "dark", label: "Dark", Icon: MoonIcon },
];

// localStorage and the device's own mode as an external store, so every switcher (and other tabs) stays in step.
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  const device = window.matchMedia?.(DARK_QUERY);
  device?.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
    device?.removeEventListener("change", listener);
  };
}
function readChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeChoice(saved) ? saved : "system";
  } catch {
    return "system";
  }
}

const deviceMode = (): Mode => (window.matchMedia?.(DARK_QUERY).matches ? "dark" : "light");
const readMode = (): Mode => {
  const choice = readChoice();
  return choice === "system" ? deviceMode() : choice;
};

/** Choosing the mode the device is already in goes back to following the device; the other one is remembered. */
function choose(mode: Mode) {
  const choice: ThemeChoice = mode === deviceMode() ? "system" : mode;
  try {
    if (choice === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Storage blocked: the mode still applies for this page view.
  }
  applyTheme(choice);
  listeners.forEach((l) => l());
}

/**
 * Colour mode as a pair of radios on the ink band, light or dark, showing the mode in use: the device's until the other
 * is chosen. The server can't know the device's, so neither is marked until hydration; the page itself is right from
 * the first paint (THEME_SCRIPT and the tokens' own media query).
 */
export function ThemeSwitcher() {
  const current = useSyncExternalStore<Mode | null>(subscribe, readMode, () => null);
  const name = useId(); // its own radio group: the header and the narrow-screen menu each render one
  return (
    <fieldset className="flex">
      <legend className="sr-only">Colour mode</legend>
      {OPTIONS.map(({ value, label, Icon }) => (
        <label
          key={value}
          title={label}
          className="relative flex size-8 cursor-pointer sm:size-9 items-center justify-center text-band-muted transition-colors duration-150 hover:text-band-ink has-checked:text-band-ink has-checked:ring-[1.5px] has-checked:ring-band-ink has-checked:ring-inset has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-band-ink"
        >
          <input
            type="radio"
            name={name}
            value={value}
            checked={current === value}
            onChange={() => choose(value)}
            className="absolute inset-0 cursor-pointer appearance-none opacity-0"
          />
          <Icon className="pointer-events-none size-4" />
          <span className="sr-only">{label}</span>
        </label>
      ))}
    </fieldset>
  );
}
