"use client";

import { useSyncExternalStore } from "react";

import type { RatingScale } from "@/lib/ratings";

export const SCALE_STORAGE_KEY = "rating-scale";

// localStorage as an external store (as in theme-switcher.tsx), so the switch and the chart stay in step.
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
function readScale(): RatingScale {
  try {
    return localStorage.getItem(SCALE_STORAGE_KEY) === "elo" ? "elo" : "points";
  } catch {
    return "points";
  }
}
function choose(scale: RatingScale) {
  try {
    localStorage.setItem(SCALE_STORAGE_KEY, scale);
  } catch {
    // Storage blocked: the choice still applies until the page is left.
  }
  listeners.forEach((l) => l());
}

/** The units ratings are shown in: points vs average (the default) or Elo; Elo when points aren't available. */
export function useRatingScale(pointsAvailable: boolean): RatingScale {
  const saved = useSyncExternalStore(subscribe, readScale, () => "points" as const);
  return pointsAvailable ? saved : "elo";
}

const OPTIONS: { value: RatingScale; label: string }[] = [
  { value: "points", label: "Points" },
  { value: "elo", label: "Elo" },
];

/**
 * Points | Elo as a labelled two-way segmented control, boxed like the Season select beside it; the chosen side is
 * filled ink. Only relabels: the
 * chart's lines don't move. Hidden when there's no points scale. The server renders Points; a saved Elo choice
 * catches up on hydration.
 */
export function ScaleSwitch({ pointsAvailable }: { pointsAvailable: boolean }) {
  const current = useRatingScale(pointsAvailable);
  if (!pointsAvailable) return null;
  return (
    <fieldset>
      <legend className="mb-1 text-xs font-semibold text-muted">Show ratings as</legend>
      <div className="flex h-10 border-[1.5px] border-rule-strong bg-surface">
        {OPTIONS.map(({ value, label }) => (
          <label
            key={value}
            className="relative flex cursor-pointer items-center px-4 text-sm font-semibold text-muted transition-colors duration-150 hover:bg-ground hover:text-ink has-checked:bg-ink has-checked:text-ground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"
          >
            <input
              type="radio"
              name="rating-scale"
              value={value}
              checked={current === value}
              onChange={() => choose(value)}
              className="absolute inset-0 cursor-pointer appearance-none opacity-0"
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
