"use client";

import { useId, useSyncExternalStore } from "react";

import { DeviceIcon, MoonIcon, SunIcon } from "@/components/icons";
import { applyTheme, isThemeChoice, THEME_STORAGE_KEY, type ThemeChoice } from "@/lib/theme";

const OPTIONS: { value: ThemeChoice; label: string; Icon: typeof SunIcon }[] = [
  { value: "system", label: "Match device", Icon: DeviceIcon },
  { value: "light", label: "Light", Icon: SunIcon },
  { value: "dark", label: "Dark", Icon: MoonIcon },
];

// localStorage as an external store, so every switcher (and other tabs) stays in step.
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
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

function choose(choice: ThemeChoice) {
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
 * Colour mode as a three-way radio group on the ink band: match the device (default), light or dark. The server
 * renders "Match device"; a saved choice was already applied before paint by THEME_SCRIPT, and the control catches
 * up on hydration.
 */
export function ThemeSwitcher() {
  const current = useSyncExternalStore(subscribe, readChoice, () => "system" as const);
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
