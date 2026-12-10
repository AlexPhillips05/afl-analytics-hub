// Display helpers for the ladder page. Pure: no React, no fetching.
import type { Ladder } from "@/lib/api";

/** 1 -> "1st", 12 -> "12th", 22 -> "22nd". */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${suffix}`;
}

/** A simulated share as a percentage that never rounds a possibility to 0% or 100%. */
export function chance(p: number): string {
  if (p <= 0) return "–";
  if (p >= 1) return "100%";
  if (p < 0.005) return "<1%";
  if (p >= 0.995) return ">99%";
  return `${Math.round(p * 100)}%`;
}

export function statusLabel(ladder: Ladder): string {
  if (ladder.status === "final") return "Final ladder";
  if (ladder.status === "in-progress") return ladder.latest_round ? `After ${ladder.latest_round}` : "In progress";
  return "Pre-season";
}

/** The narrowest run of places around the most likely one that covers `cover` of outcomes (1-based places). */
export function likelyRange(positions: number[], cover = 0.8): { from: number; to: number; share: number } {
  let lo = positions.indexOf(Math.max(...positions));
  let hi = lo;
  let share = positions[lo];
  while (share < cover - 1e-9 && (lo > 0 || hi < positions.length - 1)) {
    const left = lo > 0 ? positions[lo - 1] : -1;
    const right = hi < positions.length - 1 ? positions[hi + 1] : -1;
    if (right >= left) share += positions[++hi];
    else share += positions[--lo];
  }
  return { from: lo + 1, to: hi + 1, share };
}

/** "Most likely 3rd (35%); 85% chance of 2nd to 4th", or "Finishes 2nd" when certain. */
export function finishSummary(positions: number[]): string {
  const best = positions.indexOf(Math.max(...positions));
  if (positions[best] >= 1) return `Finishes ${ordinal(best + 1)}`;
  const { from, to, share } = likelyRange(positions);
  const span = from === to ? ordinal(from) : `${ordinal(from)} to ${ordinal(to)}`;
  return `Most likely ${ordinal(best + 1)} (${chance(positions[best])}); ${chance(share)} chance of ${span}`;
}
