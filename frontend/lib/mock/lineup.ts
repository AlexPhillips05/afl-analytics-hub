// A side's best starting line-up by points, for the results. Pure. (placeTeam in lib/draft/team.ts fills slots in
// pick order instead, for My team during the draft.)
import type { SlotGroup } from "@/lib/draft/types";
import { DRAFT_POSITIONS, isDraftPosition, type League } from "@/lib/draft/vorp";

export type SidePlayer = { id: string; positions: string[]; points: number;
  /** The slot meant for him: tried first, given up only if a better side needs it. */
  prefer?: SlotGroup };
export type BestSide = {
  starters: { group: SlotGroup; id: string | null }[]; bench: string[];
  /** Points of the starting side; an empty slot scores 0. */
  total: number;
  /** Average points of the interchange, null when there is none. */
  benchAverage: number | null;
};

/** Players in descending points, each kept if everyone kept so far still fits a slot each: the highest total. */
export function bestSide(players: SidePlayer[], league: League): BestSide {
  const slots: SlotGroup[] = [
    ...DRAFT_POSITIONS.flatMap((p) => Array.from({ length: league.starters[p] }, () => p)),
    ...Array.from({ length: league.starters.FLEX ?? 0 }, () => "FLEX" as const),
  ];
  const takes = (group: SlotGroup, p: SidePlayer) =>
    (group === "FLEX" ? p.positions.some(isDraftPosition) : p.positions.includes(group));
  const holder = new Array<SidePlayer | null>(slots.length).fill(null);
  const place = (p: SidePlayer, seen: Set<number>): boolean => {
    const first = slots.map((_, s) => s).sort((a, b) => Number(slots[b] === p.prefer) - Number(slots[a] === p.prefer));
    for (const s of first) {
      if (seen.has(s) || !takes(slots[s], p)) continue;
      seen.add(s);
      const held = holder[s];
      if (held === null || place(held, seen)) {
        holder[s] = p;
        return true;
      }
    }
    return false;
  };
  const bench: SidePlayer[] = [];
  for (const p of [...players].sort((a, b) => b.points - a.points || (a.id < b.id ? -1 : 1))) {
    if (!place(p, new Set())) bench.push(p);
  }
  return {
    starters: slots.map((group, s) => ({ group, id: holder[s]?.id ?? null })), bench: bench.map((p) => p.id),
    total: holder.reduce((n, p) => n + (p?.points ?? 0), 0),
    benchAverage: bench.length > 0 ? bench.reduce((n, p) => n + p.points, 0) / bench.length : null,
  };
}
