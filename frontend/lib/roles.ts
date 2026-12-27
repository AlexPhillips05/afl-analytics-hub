// Fantasy data (/fantasy/data; spec 2026-12-24-fantasy-role-data): URL params, sorting, shading and formatting. Pure.
import type { DvpPosition, RoleBoard, RoleCell, RolePlayer } from "@/lib/api";
import { SEARCH_MAX } from "@/lib/fantasy";

export const ROLE_STATS = ["fantasy", "dvp", "cba", "kickins", "ruck"] as const;
export type RoleStat = (typeof ROLE_STATS)[number];
/** The stats shown as a players x rounds grid; defence vs position is a table of clubs (lib/dvp.ts). */
export type GridStat = RoleBoard["stat"];
/** The page opens on fantasy points (the first option). */
export const DEFAULT_STAT: RoleStat = "fantasy";
export const STAT_LABELS: Record<RoleStat, string> = {
  fantasy: "Fantasy points", dvp: "Defence vs position", cba: "CBAs", kickins: "Kick-ins", ruck: "Ruck contests",
};
export const ROLES_PATH = "/fantasy/data";
/** `diff` (against the players' own usual scores) is defence vs position's alternative to its points (`count`). */
export type RolesShow = "share" | "count" | "diff";
export const showOptions = (stat: RoleStat): readonly RolesShow[] => (stat === "dvp" ? ["diff", "count"] : ["share", "count"]);
/** The Share | Count switch's default: fantasy points and kick-ins read as counts ("112", "5/4"), CBAs and ruck
 * contests as shares. */
export const defaultShow = (stat: RoleStat): RolesShow => (stat === "dvp" ? "diff" : stat === "cba" || stat === "ruck" ? "share" : "count");
/** Defence vs position: a club's last five games (the API's LAST_GAMES). */
export const DVP_LAST = 5;
export const DVP_POSITIONS = ["ALL", "DEF", "MID", "RUC", "FWD"] as const satisfies readonly DvpPosition[];
/** Clubs by name; the summary's position columns; one position's grid: Avg, Last 5 and the rounds. */
export type DvpSort = "club" | "all" | "def" | "mid" | "ruc" | "fwd" | "avg" | "last";
export type RolesSort = "player" | "games" | "avg" | "po" | "ho" | `r${number}` | DvpSort;
export type RolesParams = {
  season?: number; stat: RoleStat; team?: string; show: RolesShow; q?: string; sort?: RolesSort; dir: "asc" | "desc";
  limit: number;
  pos?: Exclude<DvpPosition, "ALL">;   // defence vs position: one position round by round (absent: the summary of all)
  last?: number;                       // its summary over each club's last 5 games
};
/** All clubs draws this many rows at first, and Show more adds as many again (fantasy points list ~670 players). */
export const ROLES_PAGE = 200;
const ROLES_LIMIT_MAX = 2000;

type Raw = Record<string, string | string[] | undefined>;
const one = (raw: Raw, key: string) => {
  const v = raw[key];
  return Array.isArray(v) ? v[0] : v;
};
const SORT_RE = /^(player|games|avg|po|ho|r\d{1,2})$/;
const DVP_SORT_RE = /^(club|all|def|mid|ruc|fwd)$/;
const DVP_ROUND_SORT_RE = /^(club|avg|last|r\d{1,2})$/;

export function parseRolesParams(raw: Raw): RolesParams {
  const rawStat = one(raw, "stat");
  const stat = (ROLE_STATS as readonly string[]).includes(rawStat ?? "") ? (rawStat as RoleStat) : DEFAULT_STAT;
  const show = one(raw, "show");
  const out: RolesParams = {
    stat,
    show: showOptions(stat).find((s) => s === show) ?? defaultShow(stat),
    dir: one(raw, "dir") === "asc" ? "asc" : "desc",
    limit: ROLES_PAGE,
  };
  const limit = one(raw, "limit");
  if (limit && /^\d+$/.test(limit)) {
    const n = Number(limit);
    if (n >= ROLES_PAGE && n <= ROLES_LIMIT_MAX && n % ROLES_PAGE === 0) out.limit = n;
  }
  const season = one(raw, "season");
  if (season && /^\d{4}$/.test(season)) out.season = Number(season);
  const team = one(raw, "team")?.trim();
  if (team) out.team = team;
  const q = one(raw, "q")?.trim().slice(0, SEARCH_MAX);
  if (q) out.q = q;
  const sort = one(raw, "sort");
  if (stat === "dvp") {
    const pos = DVP_POSITIONS.find((p) => p === one(raw, "pos"));
    if (pos && pos !== "ALL") out.pos = pos;
    else if (one(raw, "last") === String(DVP_LAST)) out.last = DVP_LAST;
  }
  if (sort && (stat !== "dvp" ? SORT_RE : out.pos ? DVP_ROUND_SORT_RE : DVP_SORT_RE).test(sort)) out.sort = sort as RolesSort;
  return out;
}

/** The page's URL with `overrides`; defaults are left out. Changing the stat resets the switch and the sort; changing
 * anything but the limit draws the first page again. */
export function rolesHref(params: RolesParams, overrides: Partial<RolesParams>): string {
  const next: RolesParams = { ...params, ...overrides };
  if (!("limit" in overrides) && Object.keys(overrides).length > 0) next.limit = ROLES_PAGE;
  if (overrides.stat !== undefined && overrides.stat !== params.stat) {
    next.show = defaultShow(overrides.stat);
    next.sort = undefined;
    next.dir = "desc";
    next.last = undefined;
    next.pos = undefined;
  }
  // The summary and a position's rounds have different columns (one position to another keeps the sort).
  if ("pos" in overrides && !next.pos !== !params.pos) {
    next.sort = undefined;
    next.dir = "desc";
    next.last = undefined;
  }
  const q = new URLSearchParams();
  if (next.season !== undefined) q.set("season", String(next.season));
  if (next.stat !== DEFAULT_STAT) q.set("stat", next.stat);
  if (next.team) q.set("team", next.team);
  if (next.show !== defaultShow(next.stat)) q.set("show", next.show);
  if (next.pos) q.set("pos", next.pos);
  if (next.last) q.set("last", String(next.last));
  if (next.q) q.set("q", next.q);
  if (next.sort) q.set("sort", next.sort);
  if (next.sort && next.dir !== "desc") q.set("dir", next.dir);
  if (next.limit !== ROLES_PAGE) q.set("limit", String(next.limit));
  const s = q.toString();
  return s ? `${ROLES_PATH}?${s}` : ROLES_PATH;
}

/** What a played cell shows and sorts by: its share, or its count under the Count switch. */
export function cellValue(cell: RoleCell, _stat: RoleStat, show: RolesShow): number | null {
  if (cell.status !== "played") return null;
  return show === "count" ? cell.count : cell.share;
}

/** The sort in force: the URL's, else the Avg column (whatever the switch shows), highest first. */
export const activeSort = (params: RolesParams): RolesSort => params.sort ?? (params.stat === "dvp" && !params.pos ? "all" : "avg");

function sortKey(p: RolePlayer, params: RolesParams): number | string | null {
  const { stat, show } = params;
  const sort = activeSort(params);
  if (sort === "player") return p.name;
  if (sort === "games") return p.games;
  if (sort === "po") return p.play_on_pct;
  if (sort === "ho") return p.hitout_pct;
  if (sort === "avg") return show === "count" ? p.avg_count : p.avg_share;
  const round = Number(sort.slice(1));
  const cell = p.cells.find((c) => c.round === round);
  return cell ? cellValue(cell, stat, show) : null;
}

/** Players in the URL's order; without a sort, by the Avg column as shown (share or count). Nulls always last. */
export function sortPlayers(players: RolePlayer[], params: RolesParams): RolePlayer[] {
  const sign = params.dir === "asc" ? 1 : -1;
  return [...players].sort((a, b) => {
    const ka = sortKey(a, params);
    const kb = sortKey(b, params);
    if (ka === null || kb === null) return ka === kb ? a.name.localeCompare(b.name) : ka === null ? 1 : -1;
    if (typeof ka === "string" || typeof kb === "string") return sign * String(ka).localeCompare(String(kb));
    return ka === kb ? a.name.localeCompare(b.name) : sign * (ka - kb);
  });
}

/** Kick-ins and ruck contests carry a second figure: under Count a cell stacks the two (kick-ins over play-ons, ruck
 * contests over hitouts; `sample` is the key's example), and a season rate column follows Avg (play-ons ÷ kick-ins,
 * hitouts ÷ ruck contests). */
export const PAIRS = {
  kickins: { second: "play_on", one: "kick-in", many: "kick-ins", then: "played on", key: "Kick-ins over played on", sample: [7, 6],
             rate: "play_on_pct", head: "PO%", sort: "po" },
  ruck: { second: "hitouts", one: "ruck contest", many: "ruck contests", then: "hitouts", key: "Ruck contests over hitouts",
          sample: [31, 12], rate: "hitout_pct", head: "HO%", sort: "ho" },
} as const satisfies Partial<Record<RoleStat, {
  second: keyof RoleCell; one: string; many: string; then: string; key: string; sample: readonly [number, number];
  rate: keyof RolePlayer; head: string; sort: RolesSort;
}>>;
export const pairOf = (stat: RoleStat) => (stat === "kickins" || stat === "ruck" ? PAIRS[stat] : null);

/** The rows to draw: All clubs without a search stops at the limit (in the order given); a club or a search shows
 * every player. */
export function limitPlayers<T>(players: T[], params: RolesParams): T[] {
  return params.team || params.q ? players : players.slice(0, params.limit);
}

export type ShadeStep = 0 | 1 | 2 | 3 | 4;

// Where each shade step starts (shares). Fixed round numbers, not recomputed per season (the distributions barely move
// season to season), chosen by the developer 2026-12-24 from the 2021-2026 data (natural breaks and what the club's
// top player does each game; share of coloured cells per band in brackets):
// - CBAs 25 / 50 / 75%: natural breaks 24 / 48 / 71%; 75%+ = a full-time midfielder (30 / 20 / 27 / 23%).
// - Ruck contests 15 / 40 / 65%: a club's lead ruck has a median 73% (most games 63-80%), its second about 22%; so
//   under 15% a forward filling in, then the second ruck, a shared ruck, the lead ruck (41 / 23 / 13 / 23%).
// - Kick-ins 20 / 35 / 50%: the main kicker has a median 50% (40-60%), the second about 27%; a lump at 33% (1 of 3)
//   stays in the second-kicker band (43 / 29 / 12 / 16%).
// - Fantasy share 4 / 5 / 6% of the club's points (an even share with ~22 players is about 4.5%; median 4.3%)
//   (43 / 22 / 17 / 18%).
const SHARE_FROM: Record<GridStat, [number, number, number]> = {
  fantasy: [0.04, 0.05, 0.06], cba: [0.25, 0.5, 0.75], ruck: [0.15, 0.4, 0.65], kickins: [0.2, 0.35, 0.5],
};
// Fantasy points under Count are coloured by the score itself, 60 / 80 / 100 (2021-2026: 41 / 28 / 18 / 13% of games).
const SCORE_FROM: [number, number, number] = [60, 80, 100];

/** Whether a cell's colour follows its score (fantasy points under Count) rather than its share. */
const byScore = (stat: GridStat, show: RolesShow) => stat === "fantasy" && show === "count";

function step(value: number | null, [a, b, c]: [number, number, number]): ShadeStep {
  if (value === null || value <= 0) return 0;
  if (value < a) return 1;
  if (value < b) return 2;
  if (value < c) return 3;
  return 4;
}

/** A played cell's shade: by share against the stat's bands (Count keeps the share colours), or by the score for
 * fantasy points under Count. */
export function cellStep(cell: Pick<RoleCell, "count" | "share">, stat: GridStat, show: RolesShow): ShadeStep {
  return byScore(stat, show) ? step(cell.count, SCORE_FROM) : step(cell.share, SHARE_FROM[stat]);
}

/** The key's labels for the four steps ("Under 25%" ... "75%+", or "Under 60" ... "100+" for fantasy scores). */
export function bandLabels(stat: GridStat, show: RolesShow): string[] {
  if (byScore(stat, show)) {
    const [a, b, c] = SCORE_FROM;
    return [`Under ${a}`, `${a}–${b}`, `${b}–${c}`, `${c}+`];
  }
  const [a, b, c] = SHARE_FROM[stat].map((v) => Math.round(v * 100));
  return [`Under ${a}%`, `${a}–${b}%`, `${b}–${c}%`, `${c}%+`];
}

/** What the key says the colours mean. */
export function shadedBy(stat: GridStat, show: RolesShow): string {
  if (byScore(stat, show)) return "Shaded by score:";
  const of = { fantasy: "fantasy points", cba: "centre bounces", kickins: "kick-ins", ruck: "ruck contests" }[stat];
  return `Shaded by share of the club's ${of}:`;
}

/** Shares print to one decimal for fantasy points (their bands are a point apart), whole per cent otherwise. */
export const shareDigits = (stat: RoleStat) => (stat === "fantasy" ? 1 : 0);

const DASH = "—";
export const formatShare = (v: number | null, digits = 0) => (v === null ? DASH : `${(v * 100).toFixed(digits)}%`);
export const formatAvg = (v: number | null) => (v === null ? DASH : v.toFixed(1));
