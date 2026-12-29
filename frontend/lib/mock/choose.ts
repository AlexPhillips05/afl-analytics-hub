// How a computer team picks from its opinions (opinions.ts), and the pick made for the user when time runs out. No
// randomness. A team is always kept able to finish as a sensible side: every starting slot filled and a varied
// interchange. Pure.
import { DRAFT_POSITIONS, type DraftPosition, isDraftPosition, type League } from "@/lib/draft/vorp";
import type { MockPlayer } from "@/lib/mock/types";

/** A player who would only sit on the interchange while starting slots are open looks this much worse. */
export const BENCH_EARLY = 1.25;
/** A spare ruck (in a league with no RUC slot, a second one) looks this much worse (on top of BENCH_EARLY while starting slots are open). */
export const SPARE_RUCK = 1.35;

/** A slot, as the positions it takes. */
type Slot = readonly DraftPosition[];
const NOT_RUCK: Slot = ["DEF", "MID", "FWD"];

/** How many of `players` (each a list of positions) can hold a slot each at once (Kuhn's augmenting paths). */
export function matched(players: string[][], slots: Slot[]): number {
  const holder = new Array<number>(slots.length).fill(-1);
  const place = (k: number, seen: boolean[]): boolean => {
    for (let s = 0; s < slots.length; s++) {
      if (seen[s] || !slots[s].some((p) => players[k].includes(p))) continue;
      seen[s] = true;
      if (holder[s] === -1 || place(holder[s], seen)) {
        holder[s] = k;
        return true;
      }
    }
    return false;
  };
  return players.reduce((n, _, k) => n + (place(k, new Array<boolean>(slots.length).fill(false)) ? 1 : 0), 0);
}

const times = (n: number, slot: Slot): Slot[] => Array.from({ length: n }, () => slot);

/** The starting slots. A computer team uses FLEX on a ruck only when the league has no RUC slot for him. */
export const starterSlots = (league: League): Slot[] => [
  ...DRAFT_POSITIONS.flatMap((p) => times(league.starters[p], [p])), ...times(league.starters.FLEX ?? 0, league.starters.RUC > 0 ? NOT_RUCK : DRAFT_POSITIONS),
];

/**
 * Every sensible interchange, as slots. 3 or more: at least one each of the DEF, MID and FWD the league starts, no
 * more than half (rounded up) from one position and at most one ruck. 1 or 2: different positions, no ruck.
 */
export function benches(league: League): Slot[][] {
  const { bench, starters } = league;
  const covered = NOT_RUCK.filter((p) => starters[p] > 0);
  const small = bench <= 2;
  const cap = small ? 1 : covered.length > 1 ? Math.ceil(bench / 2) : bench;
  const out: Slot[][] = [];
  for (let def = 0; def <= Math.min(cap, bench); def++) {
    for (let mid = 0; mid <= Math.min(cap, bench - def); mid++) {
      for (let ruc = 0; ruc <= (small ? 0 : Math.min(1, bench - def - mid)); ruc++) {
        const fwd = bench - def - mid - ruc;
        const count = { DEF: def, MID: mid, RUC: ruc, FWD: fwd };
        if (fwd > cap || (!small && covered.some((p) => count[p] === 0))) continue;
        out.push(DRAFT_POSITIONS.flatMap((p) => times(count[p], [p])));
      }
    }
  }
  return out;
}

/** The slots a league's computer teams fill: work out once per draft. */
export type Shape = { starters: Slot[]; sides: Slot[][]; rucks: boolean };
export const shapeOf = (league: League): Shape => {
  const starters = starterSlots(league);
  return { starters, sides: benches(league).map((b) => [...starters, ...b]), rucks: league.starters.RUC > 0 };
};

/**
 * The player a team takes: the lowest score among those who leave it a sensible side (everyone it holds fits one of
 * the shape's sides together), after the interchange and spare ruck penalties. If nobody does (a position has run
 * out, or the user's side is already lopsided), the lowest score among those who fill a starting slot, else anyone.
 */
export function choose(available: MockPlayer[], score: (p: MockPlayer) => number, roster: string[][], shape: Shape):
  MockPlayer | null {
  const starting = matched(roster, shape.starters);
  const open = starting < shape.starters.length;
  const firstRuck = !shape.rucks && !roster.some((p) => p.includes("RUC"));
  // Players with the same positions fare the same, so each mix is worked out once.
  const mixes = new Map<string, { fits: boolean; starts: boolean; factor: number }>();
  const mixOf = (positions: string[]) => {
    const key = positions.join("/");
    let mix = mixes.get(key);
    if (!mix) {
      const withHim = [...roster, positions];
      const starts = matched(withHim, shape.starters) > starting;
      const factor = (open && !starts ? BENCH_EARLY : 1) * (positions.includes("RUC") && !starts && !firstRuck ? SPARE_RUCK : 1);
      const fits = positions.some(isDraftPosition) && shape.sides.some((s) => matched(withHim, s) === withHim.length);
      mixes.set(key, mix = { fits, starts, factor });
    }
    return mix;
  };
  const lowest = (allowed: (m: { fits: boolean; starts: boolean }) => boolean) => {
    let best: MockPlayer | null = null, low = Infinity;
    for (const p of available) {
      const mix = mixOf(p.positions);
      const value = score(p) * mix.factor;
      if (allowed(mix) && value < low) [best, low] = [p, value];
    }
    return best;
  };
  return lowest((m) => m.fits) ?? lowest((m) => m.starts) ?? lowest(() => true);
}
