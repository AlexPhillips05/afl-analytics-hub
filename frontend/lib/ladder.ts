// Display helpers for the ladder page. Pure: no React, no fetching.
import type { Ladder, LadderTeam } from "@/lib/api";
import { team as clubFor } from "@/lib/teams";

/** 1 -> "1st", 12 -> "12th", 22 -> "22nd". */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${suffix}`;
}

/** A simulated share as a percentage that never rounds a possibility to 0% or 100%. */
export function chance(p: number): string {
  if (p <= 0) return "–";
  if (p >= 1) return "100%";
  if (p < 0.005) return "<1%";
  if (p >= 0.995) return ">99%";
  return `${Math.round(p * 100)}%`;
}

export function statusLabel(ladder: Ladder): string {
  if (ladder.status === "final") return "Final ladder";
  if (ladder.status === "in-progress") return ladder.latest_round ? `After ${ladder.latest_round}` : "In progress";
  return "Pre-season";
}

/** The narrowest run of places around the most likely one that covers `cover` of outcomes (1-based places). */
export function likelyRange(positions: number[], cover = 0.8): { from: number; to: number; share: number } {
  let lo = positions.indexOf(Math.max(...positions));
  let hi = lo;
  let share = positions[lo];
  while (share < cover - 1e-9 && (lo > 0 || hi < positions.length - 1)) {
    const left = lo > 0 ? positions[lo - 1] : -1;
    const right = hi < positions.length - 1 ? positions[hi + 1] : -1;
    if (right >= left) share += positions[++hi];
    else share += positions[--lo];
  }
  return { from: lo + 1, to: hi + 1, share };
}

/** "Most likely 3rd (35%); 85% chance of 2nd to 4th", or "Finishes 2nd" when certain. */
export function finishSummary(positions: number[]): string {
  const best = positions.indexOf(Math.max(...positions));
  if (positions[best] >= 1) return `Finishes ${ordinal(best + 1)}`;
  const { from, to, share } = likelyRange(positions);
  const span = from === to ? ordinal(from) : `${ordinal(from)} to ${ordinal(to)}`;
  return `Most likely ${ordinal(best + 1)} (${chance(positions[best])}); ${chance(share)} chance of ${span}`;
}

export type LadderSortKey =
  | "club" | "pts" | "pct" | "projpts" | "projpct" | "projw" | "rating" | "finals" | "top4" | "first" | "flag" | "finished" | "p" | "w" | "l" | "d";
export type SortDir = "asc" | "desc";
export type LadderSort = { key: LadderSortKey; dir: SortDir; isDefault: boolean };

type SortSpec = { value: (t: LadderTeam) => number | string | null; first: SortDir; projection: boolean };

const proj = (pick: (p: NonNullable<LadderTeam["projection"]>) => number) =>
  (t: LadderTeam) => (t.projection ? pick(t.projection) : null);

/** Every sortable column: its value (null sorts last), its first direction, and whether it needs a projection. */
export const LADDER_SORTS: Record<LadderSortKey, SortSpec> = {
  club: { value: (t) => clubFor(t.team).name, first: "asc", projection: false },
  pts: { value: (t) => t.points, first: "desc", projection: false },
  pct: { value: (t) => (t.played === 0 ? null : t.percentage), first: "desc", projection: false },
  projpts: { value: proj((p) => p.expected_points), first: "desc", projection: true },
  projpct: { value: proj((p) => p.expected_percentage), first: "desc", projection: true },
  projw: { value: proj((p) => p.expected_wins), first: "desc", projection: true },
  rating: { value: (t) => t.rating, first: "desc", projection: false },
  finals: { value: proj((p) => p.finals), first: "desc", projection: true },
  top4: { value: proj((p) => p.top4), first: "desc", projection: true },
  first: { value: proj((p) => p.first), first: "desc", projection: true },
  flag: { value: proj((p) => p.premier ?? -1), first: "desc", projection: true },
  finished: { value: (t) => t.finished, first: "asc", projection: false },
  p: { value: (t) => t.played, first: "desc", projection: false },
  w: { value: (t) => t.wins, first: "desc", projection: false },
  l: { value: (t) => t.losses, first: "desc", projection: false },
  d: { value: (t) => t.draws, first: "desc", projection: false },
};

const isKey = (k: string): k is LadderSortKey => Object.hasOwn(LADDER_SORTS, k);
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Pre-season (projected, nothing played) the table reads in projected order (the API's: projected points, then
 *  projected percentage); otherwise ladder order. */
export function defaultSortKey(ladder: Ladder): LadderSortKey {
  return ladder.status === "pre-season" && ladder.teams.some((t) => t.projection) ? "projpts" : "pts";
}

/** ?sort=finals&dir=asc -> a sort the ladder can show; anything unknown or unavailable falls back to the default. */
export function parseLadderSort(params: Record<string, string | string[] | undefined>, ladder: Ladder): LadderSort {
  const fallback = defaultSortKey(ladder);
  const asked = one(params.sort) ?? "";
  const projected = ladder.teams.some((t) => t.projection);
  const finished = ladder.teams.some((t) => t.finished !== null);
  const flag = ladder.teams.some((t) => t.projection?.premier != null);
  const available = isKey(asked) && (asked === "finished" ? finished : asked === "flag" ? flag : projected || !LADDER_SORTS[asked].projection);
  const key = available ? asked : fallback;
  const askedDir = one(params.dir);
  const dir: SortDir = key === asked && (askedDir === "asc" || askedDir === "desc") ? askedDir : LADDER_SORTS[key].first;
  return { key, dir, isDefault: key === fallback && dir === LADDER_SORTS[key].first };
}

/** Rows in the sort's order. The default is the API order as sent; ties keep the API order; nulls go last. */
export function sortLadder(teams: LadderTeam[], sort: LadderSort): LadderTeam[] {
  if (sort.isDefault) return teams;
  if (sort.key === "pts") return sort.dir === "desc" ? teams : [...teams].reverse();
  const value = LADDER_SORTS[sort.key].value;
  const sign = sort.dir === "desc" ? -1 : 1;
  return teams
    .map((t, i) => ({ t, i, v: value(t) }))
    .sort((a, b) => {
      if (a.v === null || b.v === null) return a.v === b.v ? a.i - b.i : a.v === null ? 1 : -1;
      const c = typeof a.v === "string" ? a.v.localeCompare(b.v as string) : a.v - (b.v as number);
      return sign * c || a.i - b.i;
    })
    .map((x) => x.t);
}

/** Pressing a heading: the sorted one flips; another starts in its first direction. */
export function nextLadderSort(current: LadderSort, key: LadderSortKey): { key: LadderSortKey; dir: SortDir } {
  if (current.key !== key) return { key, dir: LADDER_SORTS[key].first };
  return { key, dir: current.dir === "desc" ? "asc" : "desc" };
}

/** The ladder page's URL for a season and sort; the default sort is left out. */
export function ladderHref(p: { season: number; round?: number; sort?: { key: LadderSortKey; dir: SortDir } | null;
                               defaultKey: LadderSortKey }): string {
  let href = `/ladder?season=${p.season}`;
  if (p.round !== undefined) href += `&round=${p.round}`;
  const s = p.sort;
  if (s && !(s.key === p.defaultKey && s.dir === LADDER_SORTS[s.key].first)) href += `&sort=${s.key}&dir=${s.dir}`;
  return href;
}

/** ?round=8 -> 8; -1 is the pre-season. Anything else is undefined. */
export function parseLadderRound(v: string | string[] | undefined): number | undefined {
  const t = one(v);
  return t !== undefined && /^-?\d+$/.test(t) && Number(t) >= -1 && Number(t) <= 30 ? Number(t) : undefined;
}

/** A round in the "After round" select, as the Fantasy page's: Pre-season, Opening Round, Round 8. */
export function roundOption(round: number): string {
  if (round < 0) return "Pre-season";
  return round === 0 ? "Opening Round" : `Round ${round}`;
}

export function afterChip(round: number): string {
  if (round < 0) return "Pre-season";
  return round === 0 ? "After OR" : `After R${round}`;
}
