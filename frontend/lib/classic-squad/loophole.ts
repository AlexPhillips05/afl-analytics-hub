// The vice-captain loophole: AFL Fantasy doubles the vice-captain when the captain doesn't play. So a vice-captain who
// plays early is a free try: keep his score by making somebody who isn't playing the captain. Pure.
import { captains } from "@/lib/classic-squad/evaluate";
import type { Line, Slot } from "@/lib/classic-squad/types";

/** One of the 30 in the round. `start`: his club's first bounce in ms, null on a bye. */
export type Runner = {
  id: string; slot: Slot; positions: Line[]; chance: number; score: number; start: number | null;
  /** He certainly isn't playing: a bye, or his club's team sheet is out without him. */
  out: boolean;
};
/** Make `vice` the vice-captain. If he scores `line` or more, make `spare` captain; otherwise `captain`. */
export type Loophole = { vice: string; captain: string; spare: string; line: number; extra: number };

/** How far scores spread around the projection (past seasons). */
export const SPREAD = 24;
/** From first bounce until a score is final and the captain can be changed. */
export const GAME_MS = 2.5 * 3_600_000;
/** Worth saying, in points. */
const ENOUGH = 2;
const CHOICES = 12;

const density = (z: number) => Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI);
/** Abramowitz and Stegun 26.2.17: right to 1e-7. */
function below(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = density(z) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978
    + t * 1.330274429))));
  return z > 0 ? 1 - tail : tail;
}
/** The mean of the part of a score around `mean` above `line`, 0 when under it. */
export function above(mean: number, line: number): number {
  const z = (mean - line) / SPREAD;
  return (mean - line) * below(z) + SPREAD * density(z);
}

/** The best pair for the round, or null where it adds too little; "nobody" when everyone in the squad may play.
 * A captain who isn't playing costs no place on field: his line's emergency comes on for him, or the place was empty. */
export function loophole(men: Runner[]): Loophole | "nobody" | null {
  const idle = men.filter((m) => m.out && m.slot !== "UTIL");
  if (idle.length === 0) return men.some((m) => m.out) ? null : "nobody";
  const usual = captains(men).points;
  const best = men.filter((m) => m.chance > 0 && m.start !== null)
    .sort((a, b) => b.chance * b.score - a.chance * a.score || (a.id < b.id ? -1 : 1)).slice(0, CHOICES);
  let found: Loophole | null = null;
  for (const captain of best) {
    const safe = captain.chance * captain.score;
    for (const vice of best) {
      const over = vice.start! + GAME_MS;
      if (vice === captain || over > captain.start!) continue;
      const spare = idle.find((m) => m.start === null || m.start >= over);      // not locked before it is decided
      if (!spare) continue;
      const extra = safe + vice.chance * above(vice.score, safe) - usual;
      if (extra > (found?.extra ?? ENOUGH)) {
        found = { vice: vice.id, captain: captain.id, spare: spare.id, line: Math.round(safe), extra };
      }
    }
  }
  return found;
}
