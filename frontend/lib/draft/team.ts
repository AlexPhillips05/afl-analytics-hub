// My team in draft mode: drafted players placed into one team's slots (pins first, then a maximum matching so as many
// starter slots fill as possible, earlier picks trying their first-listed position first), the slots left open, and
// the best available player for each. Pure.
import type { SlotGroup } from "@/lib/draft/types";
import { DRAFT_POSITIONS, type DraftPosition, isDraftPosition, type League } from "@/lib/draft/vorp";

export type TeamMember = { playerId: string; positions: string[]; pin?: SlotGroup };
export type TeamSlot = { group: SlotGroup; playerId: string | null; pinned: boolean };
export type DraftTeam = {
  slots: TeamSlot[]; over: string[]; needs: Record<DraftPosition | "FLEX", number>; benchOpen: number; filled: number;
  size: number;
};
export type BestAvailable = { byPosition: Partial<Record<DraftPosition | "FLEX", string>>; bench: string | null };

/** The slot groups a player can fill: his positions, FLEX if he has any, then the bench. */
export const eligibleGroups = (positions: string[]): SlotGroup[] => {
  const own = positions.filter(isDraftPosition);
  return [...own, ...(own.length > 0 ? ["FLEX" as const] : []), "BENCH"];
};

export function placeTeam(members: TeamMember[], league: League): DraftTeam {
  const slots: TeamSlot[] = [
    ...DRAFT_POSITIONS.flatMap((g) => Array.from({ length: league.starters[g] }, () => ({ group: g, playerId: null, pinned: false }))),
    ...Array.from({ length: league.starters.FLEX ?? 0 }, () => ({ group: "FLEX" as const, playerId: null, pinned: false })),
    ...Array.from({ length: league.bench }, () => ({ group: "BENCH" as const, playerId: null, pinned: false })),
  ];
  const free = (group: SlotGroup) => slots.findIndex((s) => s.group === group && s.playerId === null);

  // 1. Pins that are valid for him and fit.
  const unpinned: TeamMember[] = [];
  for (const member of members) {
    const i = member.pin && eligibleGroups(member.positions).includes(member.pin) ? free(member.pin) : -1;
    if (i >= 0) slots[i] = { group: slots[i].group, playerId: member.playerId, pinned: true };
    else unpinned.push(member);
  }

  // 2. Maximum matching of the rest onto the free starter slots (Kuhn's augmenting paths, in pick order; positional slots, then FLEX).
  const starterSlots = slots.map((s, i) => i).filter((i) => slots[i].group !== "BENCH" && slots[i].playerId === null);
  const owner = new Map<number, number>(); // slot index -> index into unpinned
  const tryPlace = (k: number, seen: Set<number>): boolean => {
    for (const pos of unpinned[k].positions.filter(isDraftPosition)) {
      for (const s of starterSlots) {
        if (slots[s].group !== pos || seen.has(s)) continue;
        seen.add(s);
        const current = owner.get(s);
        if (current === undefined || tryPlace(current, seen)) {
          owner.set(s, k);
          return true;
        }
      }
    }
    return false;
  };
  const placed = new Set<number>();
  unpinned.forEach((_, k) => tryPlace(k, new Set()));
  for (const [s, k] of owner) {
    slots[s] = { group: slots[s].group, playerId: unpinned[k].playerId, pinned: false };
    placed.add(k);
  }

  // FLEX takes anyone with a position, so what the positional matching left over fills the open FLEX slots in pick
  // order (still a maximum matching, and earlier picks keep their positional slots).
  unpinned.forEach((member, k) => {
    if (placed.has(k) || !member.positions.some(isDraftPosition)) return;
    const f = starterSlots.find((s) => slots[s].group === "FLEX" && slots[s].playerId === null);
    if (f === undefined) return;
    slots[f] = { group: "FLEX", playerId: member.playerId, pinned: false };
    placed.add(k);
  });

  // 3. The rest: bench while it lasts, then over.
  const over: string[] = [];
  unpinned.forEach((member, k) => {
    if (placed.has(k)) return;
    const b = free("BENCH");
    if (b >= 0) slots[b] = { group: "BENCH", playerId: member.playerId, pinned: false };
    else over.push(member.playerId);
  });

  const open = (g: SlotGroup) => slots.filter((s) => s.group === g && s.playerId === null).length;
  return {
    slots, over,
    needs: Object.fromEntries([...DRAFT_POSITIONS, "FLEX" as const].map((g) => [g, open(g)])) as DraftTeam["needs"],
    benchOpen: open("BENCH"), filled: slots.filter((s) => s.playerId !== null).length, size: slots.length,
  };
}

export function bestAvailable(
  available: { player_id: string; ppr: number; vorp: number; positions: string[] }[],
  replacement: Record<DraftPosition, number>, team: DraftTeam,
): BestAvailable {
  const byPosition: BestAvailable["byPosition"] = {};
  for (const pos of DRAFT_POSITIONS) {
    if (team.needs[pos] === 0) continue;
    let best: { id: string; value: number } | null = null;
    for (const p of available) {
      if (!p.positions.includes(pos)) continue;
      const value = p.ppr - replacement[pos];
      if (best === null || value > best.value) best = { id: p.player_id, value };
    }
    if (best) byPosition[pos] = best.id;
  }
  if (team.needs.FLEX > 0) {
    // FLEX takes anyone with a position: the highest VORP, each measured at his own best position.
    let best: { id: string; value: number } | null = null;
    for (const p of available) {
      const own = p.positions.filter(isDraftPosition);
      if (own.length === 0) continue;
      const value = Math.max(...own.map((q) => p.ppr - replacement[q]));
      if (best === null || value > best.value) best = { id: p.player_id, value };
    }
    if (best) byPosition.FLEX = best.id;
  }
  const startersFull = DRAFT_POSITIONS.every((p) => team.needs[p] === 0) && team.needs.FLEX === 0;
  let bench: string | null = null;
  if (startersFull && team.benchOpen > 0) {
    let top = -Infinity;
    for (const p of available) if (p.vorp > top) [top, bench] = [p.vorp, p.player_id];
  }
  return { byPosition, bench };
}

/** Best available under My list: for each open slot, the first player in list order who fits it (FLEX: any
 * position); the bench's once starters are full. `ordered` = available players in list order. */
export function bestByOrder(ordered: { player_id: string; positions: string[] }[], team: DraftTeam): BestAvailable {
  const byPosition: BestAvailable["byPosition"] = {};
  for (const pos of DRAFT_POSITIONS) {
    if (team.needs[pos] === 0) continue;
    const first = ordered.find((p) => p.positions.includes(pos));
    if (first) byPosition[pos] = first.player_id;
  }
  if (team.needs.FLEX > 0) {
    const first = ordered.find((p) => p.positions.some(isDraftPosition));
    if (first) byPosition.FLEX = first.player_id;
  }
  const startersFull = DRAFT_POSITIONS.every((p) => team.needs[p] === 0) && team.needs.FLEX === 0;
  const bench = startersFull && team.benchOpen > 0 ? ordered[0]?.player_id ?? null : null;
  return { byPosition, bench };
}

export function bestTags(best: BestAvailable): Map<string, string[]> {
  const tags = new Map<string, string[]>();
  const add = (id: string, tag: string) => tags.set(id, [...(tags.get(id) ?? []), tag]);
  for (const pos of DRAFT_POSITIONS) {
    const id = best.byPosition[pos];
    if (id) add(id, `Best ${pos}`);
  }
  if (best.byPosition.FLEX) add(best.byPosition.FLEX, "Best FLEX");
  if (best.bench) add(best.bench, "Best bench");
  return tags;
}
