// What a list shows: each line's overall rank (on-board players only), position ranks and tier. Also the interface
// draft mode and the mock draft use (orderedPlayers, listGroups). Pure.
import type { FantasyPlayerRow } from "@/lib/api";
import type { BoardGroup } from "@/lib/fantasy";
import type { ListEntry } from "@/lib/list/types";

export type PosRank = { position: string; rank: number };
export type ListLine =
  | { kind: "player"; entry: Extract<ListEntry, { kind: "player" }>; row: FantasyPlayerRow | null; rank: number | null;
      posRanks: PosRank[]; tier: number }
  | { kind: "tier"; key: string; tier: number };

export function listLines(entries: ListEntry[], rowOf: ReadonlyMap<string, FantasyPlayerRow>): ListLine[] {
  const counts = new Map<string, number>();
  let rank = 0;
  let tier = 1;
  return entries.map((e): ListLine => {
    if (e.kind === "tier") return { kind: "tier", key: e.key, tier: ++tier };
    const row = rowOf.get(e.id) ?? null;
    if (row === null) return { kind: "player", entry: e, row, rank: null, posRanks: [], tier };
    const posRanks = row.positions.map((position) => {
      const n = (counts.get(position) ?? 0) + 1;
      counts.set(position, n);
      return { position, rank: n };
    });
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
