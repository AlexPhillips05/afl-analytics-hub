// A view-only sort of the pre-draft list by one of its figures. The list itself (its order, ranks and tier breaks) is
// untouched: the page shows the players sorted, with tier breaks hidden, until the user goes back to their order.
// Players with no value, and players no longer on the board, go last; ties keep the list's order. Pure.
import { adpOf, type AdpPlatform } from "@/lib/adp";
import type { FantasyPlayerRow } from "@/lib/api";
import type { ListLine } from "@/lib/list/ranks";

export type ListSortKey = "avg" | "games" | "total" | "vorp" | "last" | "adp";
export type ListSort = { key: ListSortKey; dir: "desc" | "asc" } | null;

export const SORT_LABELS: Record<ListSortKey, string> = {
  avg: "Proj avg", games: "Games", total: "Total", vorp: "VORP", last: "last season's average", adp: "ADP",
};

function value(row: FantasyPlayerRow, key: ListSortKey, platform: AdpPlatform): number | null {
  switch (key) {
    case "avg": return row.expected_season_avg;
    case "games": return row.expected_games_remaining;
    case "total": return row.expected_season_total;
    case "vorp": return row.vorp;
    case "last": return row.last_season_avg ?? null;
    case "adp": return adpOf(row, platform);
  }
}

/** ADP is a draft position (lower = earlier), so it starts lowest first; every other figure highest first. */
export const firstDir = (key: ListSortKey): "desc" | "asc" => (key === "adp" ? "asc" : "desc");

/** A header click: sort by it, then reverse it, then back to the list's own order. */
export function nextSort(current: ListSort, key: ListSortKey): ListSort {
  if (current === null || current.key !== key) return { key, dir: firstDir(key) };
  return current.dir === firstDir(key) ? { key, dir: current.dir === "desc" ? "asc" : "desc" } : null;
}

type PlayerLine = Extract<ListLine, { kind: "player" }>;

export function sortLines(lines: ListLine[], sort: NonNullable<ListSort>, platform: AdpPlatform): PlayerLine[] {
  const sign = sort.dir === "desc" ? -1 : 1;
  return lines
    .filter((l): l is PlayerLine => l.kind === "player")
    .map((line, i) => ({ line, i, v: line.row === null ? null : value(line.row, sort.key, platform) }))
    .sort((a, b) => {
      if (a.v === null || b.v === null) return a.v === b.v ? a.i - b.i : a.v === null ? 1 : -1;
      return sign * (a.v - b.v) || a.i - b.i;
    })
    .map((x) => x.line);
}
