// With / without (/fantasy/with-without): URL params, player picking, sorting and formatting. Pure.
import type { WithWithoutPlayer, WithWithoutPlayers, WithWithoutRow } from "@/lib/api";
import { matchesSearch, SEARCH_MAX } from "@/lib/fantasy";
import { team } from "@/lib/teams";

export const WITH_WITHOUT_PATH = "/fantasy/with-without";
export const BACKS = ["1", "2", "3", "all"] as const;
export type Back = (typeof BACKS)[number];
export const DEFAULT_BACK: Back = "2";
export const SORTS = ["player", "likely", "diff", "with", "without", "gameswith", "games", "cba", "kickins", "ruck"] as const;
export type WithWithoutSort = (typeof SORTS)[number];
export const FOUND_MAX = 6; // players listed under a search

export type WithWithoutParams = {
  view?: "player"; club?: string; player?: string; back?: Back; sort?: WithWithoutSort; dir?: "asc" | "desc"; q?: string;
};

type Raw = Record<string, string | string[] | undefined>;
const one = (raw: Raw, key: string) => {
  const v = raw[key];
  return Array.isArray(v) ? v[0] : v;
};

/** Defaults are left out, so the plain URL stays plain. */
export function parseWithWithoutParams(raw: Raw): WithWithoutParams {
  const player = one(raw, "player");
  const club = one(raw, "club");
  const sort = SORTS.find((s) => s === one(raw, "sort"));
  const dir = one(raw, "dir");
  return {
    view: one(raw, "view") === "player" ? "player" : undefined,
    club: club && /^[A-Za-z ]{1,40}$/.test(club) ? club : undefined,
    player: player && /^\w{1,40}$/.test(player) ? player : undefined,
    back: BACKS.find((b) => b !== DEFAULT_BACK && b === one(raw, "back")),
    sort,
    dir: sort && (dir === "asc" || dir === "desc") ? dir : undefined,
    q: one(raw, "q")?.trim().slice(0, SEARCH_MAX) || undefined,
  };
}

/** `club` is only for choosing a player: once there is one, he says which club. */
export function withWithoutHref(params: WithWithoutParams, overrides: Partial<WithWithoutParams> = {}): string {
  const next = { ...params, ...overrides };
  if (next.player) next.club = undefined;
  const q = new URLSearchParams();
  for (const key of ["view", "club", "player", "back", "sort", "dir", "q"] as const) {
    if (next[key] !== undefined) q.set(key, next[key]);
  }
  const s = q.toString();
  return s ? `${WITH_WITHOUT_PATH}?${s}` : WITH_WITHOUT_PATH;
}

/** The look-back's years: "2025–2026", or "2026". */
export const years = (first: number, last: number) => (first === last ? String(last) : `${first}–${last}`);

const FIRST_SEASON = 2021;
/** A look back as its years ("2025–2026"): they fit half a phone's width, where the words were cut off. */
export function backLabel(back: Back, season: number): string {
  const first = back === "all" ? FIRST_SEASON : Math.max(FIRST_SEASON, season - Number(back) + 1);
  return years(first, season);
}

/** Where a player off the club's list is: "Now GEE", or "Former" when he is on nobody's. Null while he is still there. */
export const departure = (p: Pick<WithWithoutPlayer, "left" | "now">) =>
  !p.left ? null : p.now ? `Now ${team(p.now).code}` : "Former";

export const clubNames = (players: WithWithoutPlayer[]) =>
  [...new Set(players.map((p) => p.team))].sort((a, b) => team(a).name.localeCompare(team(b).name));

/** Players matching a search, highest average first: the one looked for is usually near the top. */
export const findPlayers = ({ players }: WithWithoutPlayers, q: string) =>
  players.filter((p) => matchesSearch(p.name, q)).sort((a, b) => (b.avg ?? 0) - (a.avg ?? 0) || a.name.localeCompare(b.name));

const change = (a: number | null, b: number | null) => (a === null || b === null ? null : b - a);
const VALUE: Record<Exclude<WithWithoutSort, "player">, (r: WithWithoutRow) => number | null> = {
  likely: (r) => r.likely, diff: (r) => r.diff, with: (r) => r.together.avg, without: (r) => r.without.avg,
  gameswith: (r) => r.together.games, games: (r) => r.without.games,
  cba: (r) => change(r.together.cba_share, r.without.cba_share),
  kickins: (r) => change(r.together.kick_in_share, r.without.kick_in_share),
  ruck: (r) => change(r.together.ruck_share, r.without.ruck_share),
};

export const activeSort = (p: WithWithoutParams) => p.sort ?? "likely";
export const activeDir = (p: WithWithoutParams) => p.dir ?? (activeSort(p) === "player" ? "asc" : "desc");

/** A share column sorts by its change; a row without the figure goes last either way. */
export function sortRows(rows: WithWithoutRow[], params: WithWithoutParams): WithWithoutRow[] {
  const sort = activeSort(params);
  const sign = activeDir(params) === "asc" ? 1 : -1;
  const byName = (a: WithWithoutRow, b: WithWithoutRow) => a.name.localeCompare(b.name);
  if (sort === "player") return [...rows].sort((a, b) => sign * byName(a, b));
  return [...rows].sort((a, b) => {
    const va = VALUE[sort](a);
    const vb = VALUE[sort](b);
    if (va === null || vb === null) return va === vb ? byName(a, b) : va === null ? 1 : -1;
    return sign * (va - vb) || byName(a, b);
  });
}

/** "+3.6", "−0.7"; a value that prints as zero has no sign. */
export function signed(v: number): string {
  const text = Math.abs(v).toFixed(1);
  return text === "0.0" ? text : `${v > 0 ? "+" : "−"}${text}`;
}

export type ShareSort = "cba" | "kickins" | "ruck";
const SHARE = { cba: "cba_share", kickins: "kick_in_share", ruck: "ruck_share" } as const;
export const shareOf = (f: Record<(typeof SHARE)[ShareSort], number | null>, sort: ShareSort) => f[SHARE[sort]];
/** The share columns with something in them: one that is a dash in every row is left out. */
export const shareColumns = (rows: WithWithoutRow[]) => (["cba", "kickins", "ruck"] as const).filter((s) =>
  rows.some((r) => shareChange(shareOf(r.together, s), shareOf(r.without, s)) !== "—"));

export const percent = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
/** "5% → 51%"; a dash when he had none either way, so the columns that matter stand out. */
export function shareChange(a: number | null, b: number | null): string {
  const [from, to] = [percent(a), percent(b)];
  return ["—", "0%"].includes(from) && ["—", "0%"].includes(to) ? "—" : `${from} → ${to}`;
}
