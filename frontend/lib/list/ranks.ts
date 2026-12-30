// What a list shows: each line's overall rank (on-board players only), position ranks and tier. Also the interface
// draft mode and the mock draft use (orderedPlayers, listGroups). Pure.
import type { FantasyPlayerRow } from "@/lib/api";
import type { BoardGroup } from "@/lib/fantasy";
import type { ListEntry } from "@/lib/list/types";

/** `tied`: another player there has the same projected average, to the tenth shown. */
export type PosRank = { position: string; rank: number; tied: boolean };
export type ListLine =
  | { kind: "player"; entry: Extract<ListEntry, { kind: "player" }>; row: FantasyPlayerRow | null; rank: number | null;
      posRanks: PosRank[]; tier: number }
  | { kind: "tier"; key: string; tier: number };

/**
 * Each board player's place at each of his positions by projected season average, whatever order the list is in: a
 * midfielder-forward is ranked against every midfielder and every forward. Equal averages (as printed) share a place.
 */
export function positionRanks(rows: Iterable<FantasyPlayerRow>): Map<string, PosRank[]> {
  const at = new Map<string, number[]>();
  const all = [...rows].filter((r) => r.expected_season_avg !== null);
  const tenths = (r: FantasyPlayerRow) => Number(r.expected_season_avg!.toFixed(1));
  for (const r of all) for (const p of r.positions) at.set(p, [...(at.get(p) ?? []), tenths(r)]);
  for (const avgs of at.values()) avgs.sort((a, b) => b - a);
  return new Map(all.map((r) => [r.player_id, r.positions.map((position) => {
    const avgs = at.get(position)!, first = avgs.indexOf(tenths(r));
    return { position, rank: first + 1, tied: avgs[first + 1] === avgs[first] };
  })]));
}

/** "MID 4", or "MID =8" when he shares the place. */
export const posRankLabel = (p: PosRank): string => `${p.position} ${p.tied ? "=" : ""}${p.rank}`;

export function listLines(entries: ListEntry[], rowOf: ReadonlyMap<string, FantasyPlayerRow>): ListLine[] {
  const ranks = positionRanks(rowOf.values());
  let rank = 0;
  let tier = 1;
  return entries.map((e): ListLine => {
    if (e.kind === "tier") return { kind: "tier", key: e.key, tier: ++tier };
    const row = rowOf.get(e.id) ?? null;
    if (row === null) return { kind: "player", entry: e, row, rank: null, posRanks: [], tier };
    const posRanks = ranks.get(e.id) ?? [];
    return { kind: "player", entry: e, row, rank: ++rank, posRanks, tier };
  });
}

export function orderedPlayers(entries: ListEntry[], rowOf: ReadonlyMap<string, FantasyPlayerRow>): FantasyPlayerRow[] {
  return entries.flatMap((e) => (e.kind === "player" && rowOf.has(e.id) ? [rowOf.get(e.id)!] : []));
}

/** The list as board groups ("Tier N", the tier's on-board rows); tiers with no on-board player are dropped. */
export function listGroups(entries: ListEntry[], rowOf: ReadonlyMap<string, FantasyPlayerRow>): BoardGroup[] {
  const out: BoardGroup[] = [];
  let current: BoardGroup = { label: "Tier 1", rows: [], start: 0 };
  let tier = 1;
  let count = 0;
  for (const e of entries) {
    if (e.kind === "tier") {
      if (current.rows.length > 0) out.push(current);
      current = { label: `Tier ${++tier}`, rows: [], start: count };
    } else if (rowOf.has(e.id)) {
      current.rows.push(rowOf.get(e.id)!);
      count += 1;
    }
  }
  if (current.rows.length > 0) out.push(current);
  return out;
}
