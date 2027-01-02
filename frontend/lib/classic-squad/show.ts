// What the visitor chose to see on the squad's players: the stat at the lower right of a box, and which price change.
// Kept in this browser. Pure but for the two storage functions.
import { owned } from "@/lib/classic";
import type { Box } from "@/lib/classic-squad/view";

const mean = (scores: number[]) => scores.reduce((t, s) => t + s, 0) / scores.length;
const percent = (share: number) => `${Math.round(share * 100)}%`;

/** `season`: needs scores from this season, so it isn't offered before there are any. */
type Stat = { name: string; short: string | ((b: Box) => string); season?: true; of: (b: Box) => string | null };
export const STATS = {
  owned: { name: "Ownership", short: "Owned by", of: (b) => (b.owned === null ? null : owned(b.owned)) },
  plays: { name: "Chance of playing", short: "Plays", of: (b) => (b.chance === null ? null : percent(b.chance)) },
  avg: { name: "Projected average", short: "Average", of: (b) => (b.avg === null ? null : b.avg.toFixed(1)) },
  season: { name: "Season average", short: (b) => `${b.seasonOf} average`,
    of: (b) => (b.seasonAvg === null ? null : b.seasonAvg.toFixed(1)) },
  breakeven: { name: "Breakeven", short: "Breakeven",
    of: (b) => (b.breakeven === null ? null : String(Math.round(b.breakeven)).replace("-", "−")) },
  value: { name: "Points per $100k", short: "Points per $100k",
    of: (b) => (b.avg === null ? null : (b.avg / (b.price / 100_000)).toFixed(1)) },
  bye: { name: "Next bye", short: "Bye", of: (b) => (b.bye === null ? null : `R${b.bye}`) },
  last: { name: "Last score", short: "Last score", season: true,
    of: (b) => (b.recent.length ? String(Math.round(b.recent[0])) : null) },
  last3: { name: "Last 3 average", short: "Last 3", season: true,
    of: (b) => (b.recent.length ? mean(b.recent.slice(0, 3)).toFixed(1) : null) },
} satisfies Record<string, Stat> as Record<
  "owned" | "plays" | "avg" | "season" | "breakeven" | "value" | "bye" | "last" | "last3", Stat>;
export type StatName = keyof typeof STATS;
/** next: projected, by the end of the round on show. last: real, after the last round. */
export type PriceChange = "next" | "last";
export type Show = { stat: StatName; price: PriceChange };
export const SHOW: Show = { stat: "owned", price: "next" };

/** What a box's stat is called, for a screen reader: "2026 average". */
export const statName = (stat: StatName, b: Box) => {
  const { short } = STATS[stat];
  return typeof short === "string" ? short : short(b);
};

export const changeOf = (b: Box, price: PriceChange) => (price === "next" ? b.changes[0] ?? null : b.lastChange);

const KEY = "btp-classic-show";
export function readShow(): Show {
  try {
    const kept = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<Show> | null;
    return {
      stat: kept?.stat && Object.hasOwn(STATS, kept.stat) ? kept.stat : SHOW.stat,
      price: kept?.price === "last" ? "last" : "next",
    };
  } catch {
    return SHOW;
  }
}
export function writeShow(show: Show): void {
  try { window.localStorage.setItem(KEY, JSON.stringify(show)); } catch { /* not saving */ }
}
