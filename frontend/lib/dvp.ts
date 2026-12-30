// Defence vs position (/fantasy/data?stat=dvp): figures, order, shading and formatting. Pure.
import type { DvpBoard, DvpFigures, DvpPosition, DvpTeam } from "@/lib/api";
import { activeSort, DVP_POSITIONS, type DvpSort, type RolesParams } from "@/lib/roles";
import { team } from "@/lib/teams";

export const DVP_COLUMNS = DVP_POSITIONS.map((position) => ({
  position, sort: position.toLowerCase() as DvpSort, label: position === "ALL" ? "All" : position,
}));

export const cellOf = (t: DvpTeam, position: DvpPosition) => t.cells.find((c) => c.position === position)!;
/** A summary cell's figures: the season's, or the club's last five games'. */
export const summaryOf = (t: DvpTeam, position: DvpPosition, params: RolesParams) =>
  params.last ? cellOf(t, position).last : cellOf(t, position).season;
/** The number shown: the difference from the players' usual scores, or their average score under Points. */
export const shown = (f: DvpFigures, params: RolesParams) => (params.show === "diff" ? f.diff : f.avg);

function sortValue(t: DvpTeam, board: DvpBoard, params: RolesParams): number | null {
  const sort = activeSort(params);
  if (!params.pos) {
    return shown(summaryOf(t, DVP_COLUMNS.find((c) => c.sort === sort)?.position ?? "ALL", params), params);
  }
  const cell = cellOf(t, params.pos);
  if (sort === "last") return shown(cell.last, params);
  if (/^r\d/.test(sort)) {
    const i = board.rounds.findIndex((r) => r.round === Number(sort.slice(1)));
    return i < 0 ? null : shown(cell.rounds[i], params);
  }
  return shown(cell.season, params);
}

/** Clubs in the URL's order: a column's figure (best match-ups first unless `asc`) or name. No figure: last. */
export function sortClubs(board: DvpBoard, params: RolesParams): DvpTeam[] {
  const sign = params.dir === "asc" ? 1 : -1;
  const byName = (a: DvpTeam, b: DvpTeam) => team(a.team).name.localeCompare(team(b.team).name);
  if (activeSort(params) === "club") return [...board.teams].sort((a, b) => sign * byName(a, b));
  return [...board.teams].sort((a, b) => {
    const va = sortValue(a, board, params);
    const vb = sortValue(b, board, params);
    if (va === null || vb === null) return va === vb ? byName(a, b) : va === null ? 1 : -1;
    return sign * (va - vb) || byName(a, b);
  });
}

/** Each club's place in a summary column by the figure shown; 1 = players score the most against it. */
export function ranks(board: DvpBoard, position: DvpPosition, params: RolesParams): Map<string, number> {
  const values = board.teams.flatMap((t) => {
    const v = shown(summaryOf(t, position, params), params);
    return v === null ? [] : [[t.team, v] as const];
  });
  return new Map(values.map(([name, v]) => [name, values.filter(([, w]) => w > v).length + 1]));
}

// Bands of the difference from the players' usual scores (points), under Points too, so a colour means one thing.
// Over 2021-2026 about half the clubs' season figures fall inside 2, and one to three a position go past 5 (rucks more).
export type DvpBand = "much-less" | "less" | "same" | "more" | "much-more";
export const DVP_KEY: { band: DvpBand; label: string }[] = [
  { band: "much-less", label: "Below −5" }, { band: "less", label: "−5 to −2" }, { band: "same", label: "Within 2" },
  { band: "more", label: "+2 to +5" }, { band: "much-more", label: "Above +5" },
];
/** By the difference rounded as it is printed (`digits`), so two cells reading "−5" share a colour. */
export function band(value: number, digits: number): DvpBand {
  const diff = Number(value.toFixed(digits));
  if (Math.abs(diff) <= 2) return "same";
  if (diff > 0) return diff > 5 ? "much-more" : "more";
  return diff < -5 ? "much-less" : "less";
}

/** Each band's fill: its own two-sided scale, not the share steps (yellow is second highest there). About usual has none. */
export const DVP_FILL: Record<DvpBand, string> = {
  "much-less": "bg-below-2", less: "bg-below-1", same: "", more: "bg-above-1", "much-more": "bg-above-2",
};
/** "+3.1", "−2.5" or "0.0". */
export function signed(v: number, digits: number): string {
  const s = Math.abs(v).toFixed(digits);
  return Number(s) === 0 ? s : `${v > 0 ? "+" : "−"}${s}`;
}

/** "+3.1", "−2.5" or "0.0" for a difference; the plain figure under Points. */
export function formatFigure(v: number | null, params: RolesParams, digits: number): string {
  if (v === null) return "—";
  return params.show === "diff" ? signed(v, digits) : Math.abs(v).toFixed(digits);
}
