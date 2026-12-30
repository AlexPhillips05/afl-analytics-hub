// What byes do to a mock draft side: who is off each bye round, and whether the rest can still fill the starting
// spots. Pure.
import type { Byes } from "@/lib/byes";
import type { League } from "@/lib/draft/vorp";
import { bestSide } from "@/lib/mock/lineup";
import type { MockPlayer } from "@/lib/mock/types";

/** `short`: starting spots left empty that round though the whole side could fill them. */
export type ByeLoad = { round: number; off: MockPlayer[]; short: number };

/** Every bye round to come, first to last. */
export const byeRounds = (byes: Byes): number[] => [...new Set(Object.values(byes).flat())].sort((a, b) => a - b);

/**
 * The side's bye rounds. `short` stays 0 until the side has as many players as starting spots (before that nothing
 * has cover yet). A side with no spare ruckman isn't called short of a ruck: most carry only one, so it would be on
 * nearly always.
 */
export function byeLoads(side: MockPlayer[], league: League, byes: Byes): ByeLoad[] {
  const rucks = side.filter((p) => p.positions.includes("RUC"));
  const spots = Object.values(league.starters).reduce((n, s) => n + (s ?? 0), 0);
  const noCover = league.starters.RUC > 0 && rucks.length <= league.starters.RUC;
  const counted = noCover ? side.filter((p) => !rucks.includes(p)) : side;
  const asked = noCover ? { ...league, starters: { ...league.starters, RUC: 0 } } : league;
  const empty = (players: MockPlayer[]) => bestSide(players.map((p) => ({ id: p.id, positions: p.positions, points: 0 })), asked)
    .starters.filter((s) => s.id === null).length;
  const usual = empty(counted);
  return byeRounds(byes).map((round) => {
    const isOff = (p: MockPlayer) => byes[p.team]?.includes(round) ?? false;
    const off = side.filter(isOff);
    const short = side.length < spots || off.length === 0 ? 0 : empty(counted.filter((p) => !isOff(p))) - usual;
    return { round, off, short };
  });
}

/** The round that hurts most: the most spots short, then the most players off, then the earliest; null with nobody off. */
export function worstBye(loads: ByeLoad[]): ByeLoad | null {
  const worst = [...loads].sort((a, b) => b.short - a.short || b.off.length - a.off.length || a.round - b.round)[0];
  return worst === undefined || worst.off.length === 0 ? null : worst;
}
