// Snake order: odd rounds run first team to last, even rounds back again. Picks, rounds and teams are 0-based. Pure.
import type { PickNumbers } from "@/lib/mock/types";

export const roundOf = (pick: number, teams: number): number => Math.floor(pick / teams);

/** The team making a pick. */
export function teamAt(pick: number, teams: number): number {
  const place = pick % teams;
  return roundOf(pick, teams) % 2 === 0 ? place : teams - 1 - place;
}

/** The pick a team makes in a round. */
export function pickAt(round: number, team: number, teams: number): number {
  return round * teams + (round % 2 === 0 ? team : teams - 1 - team);
}

/** A pick's number: "2.8" is round 2, its 8th pick; "#18" the same pick counted through the whole draft. */
export const pickLabel = (pick: number, teams: number, numbers: PickNumbers = "round"): string =>
  (numbers === "overall" ? `#${pick + 1}` : `${roundOf(pick, teams) + 1}.${(pick % teams) + 1}`);

/** A team's player ids, in the order it picked them. */
export const teamPicks = (picks: string[], team: number, teams: number): string[] =>
  picks.filter((_, i) => teamAt(i, teams) === team);
