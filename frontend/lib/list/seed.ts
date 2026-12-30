// Starting orders for a list ("Start from"). Players without a value go last, in model-average order. Pure.
import { ADP_PLATFORMS, adpOf, type AdpPlatform } from "@/lib/adp";
import type { FantasyPlayerRow } from "@/lib/api";
import type { ListEntry, ListSource } from "@/lib/list/types";

export const LIST_SOURCES: ListSource[] = ["avg", "vorp", "last", "market", ...ADP_PLATFORMS.map((p) => `adp:${p.id}` as const)];

const adpLabels = Object.fromEntries(ADP_PLATFORMS.map((p) => [`adp:${p.id}`, () => `ADP: ${p.label}`])) as
  Record<Extract<ListSource, `adp:${string}`>, () => string>;
export const SOURCE_LABELS: Record<ListSource, (lastSeason: number) => string> = {
  avg: () => "Model average", vorp: () => "Model VORP", last: (y) => `${y} average`, market: () => "Market rank", ...adpLabels,
};

/** The value a source orders by, higher first (market rank and ADP are negated: lower comes first). */
function key(row: FantasyPlayerRow, source: ListSource): number | null {
  if (source === "avg") return row.expected_season_avg;
  if (source === "vorp") return row.vorp;
  if (source === "last") return row.last_season_avg ?? null;
  if (source === "market") return row.market_rank === undefined ? null : -row.market_rank;   // the mock draft's order
  const adp = adpOf(row, source.slice(4) as AdpPlatform);
  return adp === null ? null : -adp;
}

const byModelAverage = (rows: FantasyPlayerRow[]) =>
  rows.map((row, i) => ({ row, i })).sort((a, b) =>
    (b.row.expected_season_avg ?? -Infinity) - (a.row.expected_season_avg ?? -Infinity) || a.i - b.i).map((x) => x.row);

export function sortedBy(rows: FantasyPlayerRow[], source: ListSource): FantasyPlayerRow[] {
  return byModelAverage(rows).map((row, i) => ({ row, i, v: key(row, source) })).sort((a, b) => {
    if (a.v === null || b.v === null) return a.v === b.v ? a.i - b.i : a.v === null ? 1 : -1;
    return b.v - a.v || a.i - b.i;
  }).map((x) => x.row);
}

export function seedEntries(rows: FantasyPlayerRow[], source: ListSource): ListEntry[] {
  return sortedBy(rows, source).map((r) => ({ kind: "player", id: r.player_id, name: r.name }));
}

export function sourceAvailable(rows: FantasyPlayerRow[], source: ListSource): boolean {
  return !(source === "market" || source.startsWith("adp:")) || rows.some((r) => key(r, source) !== null);
}
