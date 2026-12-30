// Display helpers and URL settings for the AFL Fantasy board. Pure: no React, no fetching.
import type {
  FantasyEstimate, FantasyFixture, FantasyGameRow, FantasyHistoryRow, FantasyPlayerDetail, FantasyPlayerRow,
  FantasyRound, FantasyRoundRow, InjuryNote, Source,
} from "@/lib/api";
import { chance } from "@/lib/ladder";

export const SORTS = ["avg", "total", "vorp", "last", "hundred", "games", "next"] as const;
export type FantasySort = (typeof SORTS)[number];
/** The sorts the board splits into tiers (value drops a draft cares about); games and next-game chance aren't tiered. */
export const TIERED_SORTS: readonly FantasySort[] = ["avg", "total", "vorp"];
export const POSITIONS = ["ALL", "DEF", "MID", "RUC", "FWD"] as const;
export type FantasyPosition = (typeof POSITIONS)[number];
export const VIEWS = ["rankings", "round"] as const;
export type FantasyView = (typeof VIEWS)[number];
/** This round's two layouts: every player in one ranked list (the default), or game by game. */
export const ROUND_LAYOUTS = ["players", "games"] as const;
export type RoundLayout = (typeof ROUND_LAYOUTS)[number];

export const BASES = ["round", "game"] as const;
export type VorpBasis = (typeof BASES)[number];

export type FantasyParams = {
  season?: number;
  round?: number;
  /** This round view's game round (the board's `round` is the projection it follows). */
  game?: number;
  view: FantasyView;
  /** This round's layout. */
  layout: RoundLayout;
  position: FantasyPosition;
  sort: FantasySort;
  leagueSize: number;
  def: number;
  mid: number;
  ruc: number;
  fwd: number;
  /** FLEX starter slots per team (any position). */
  flex: number;
  bench: number;
  player?: string;
  all: boolean;
  /** Rankings search: only players whose name contains it (case and accents ignored). */
  q?: string;
  /** VORP basis: points per remaining round (counts missed games) or per game (assumes bench cover). */
  basis: VorpBasis;
  /** Draft mode (Season view): the whole pool in the browser. */
  draft: boolean;
  /** Season view: each club's byes to come beside its players. */
  byes?: boolean;
};

/** The longest search kept from the URL. */
export const SEARCH_MAX = 40;

const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Whether a player's name matches a search: every word of it appears in his name ("nick dai" finds Nick Daicos). */
export function matchesSearch(name: string, search: string | undefined): boolean {
  const words = fold(search ?? "").split(/\s+/).filter(Boolean);
  const folded = fold(name);
  return words.every((w) => folded.includes(w));
}

export const FANTASY_DEFAULTS = {
  leagueSize: 10, def: 2, mid: 3, ruc: 1, fwd: 2, flex: 0, bench: 4, sort: "avg", position: "ALL", view: "rankings",
  layout: "players", basis: "round",
} as const;

/** Inclusive limits of each league setting; the league size also steps by 2. */
export const FANTASY_LIMITS = {
  leagueSize: { min: 6, max: 20, step: 2 },
  def: { min: 0, max: 6, step: 1 },
  mid: { min: 0, max: 8, step: 1 },
  ruc: { min: 0, max: 2, step: 1 },
  fwd: { min: 0, max: 6, step: 1 },
  flex: { min: 0, max: 4, step: 1 },
  bench: { min: 0, max: 8, step: 1 },
} as const;

type RawParams = URLSearchParams | Record<string, string | string[] | undefined>;
type SettingKey = keyof typeof FANTASY_LIMITS;

function raw(params: RawParams, key: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(key) ?? undefined;
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

function whole(text: string | undefined): number | undefined {
  return text !== undefined && /^\d+$/.test(text) ? Number(text) : undefined;
}

/** A round in the URL: -1 is the pre-season projection, 0 the Opening Round. */
function roundParam(text: string | undefined): number | undefined {
  return text === "-1" ? -1 : whole(text);
}

function setting(params: RawParams, key: string, name: SettingKey): number {
  const value = whole(raw(params, key));
  const { min, max, step } = FANTASY_LIMITS[name];
  if (value === undefined || value < min || value > max || (value - min) % step !== 0) return FANTASY_DEFAULTS[name];
  return value;
}

/** Typed settings from the page's search params; anything invalid or out of range falls back to its default. */
export function parseFantasyParams(params: RawParams): FantasyParams {
  const sort = raw(params, "sort");
  const position = raw(params, "position")?.toUpperCase();
  const view = raw(params, "view");
  const layout = raw(params, "layout");
  return {
    season: whole(raw(params, "season")),
    round: roundParam(raw(params, "round")),
    game: whole(raw(params, "game")),
    view: VIEWS.find((v) => v === view) ?? FANTASY_DEFAULTS.view,
    layout: ROUND_LAYOUTS.find((l) => l === layout) ?? FANTASY_DEFAULTS.layout,
    position: POSITIONS.find((p) => p === position) ?? FANTASY_DEFAULTS.position,
    sort: SORTS.find((s) => s === sort) ?? FANTASY_DEFAULTS.sort,
    leagueSize: setting(params, "league_size", "leagueSize"),
    def: setting(params, "def", "def"),
    mid: setting(params, "mid", "mid"),
    ruc: setting(params, "ruc", "ruc"),
    fwd: setting(params, "fwd", "fwd"),
    flex: setting(params, "flex", "flex"),
    bench: setting(params, "bench", "bench"),
    player: raw(params, "player") || undefined,
    all: raw(params, "all") === "1",
    q: raw(params, "q")?.trim().slice(0, SEARCH_MAX) || undefined,
    draft: raw(params, "draft") === "1",
    byes: raw(params, "byes") === "1" || undefined,
    basis: BASES.find((b) => b === raw(params, "basis")) ?? FANTASY_DEFAULTS.basis,
  };
}

/** `/fantasy?...` for the settings with the overrides applied; defaults are left out of the URL. */
export function fantasyHref(settings: FantasyParams, overrides: Partial<FantasyParams> = {}): string {
  const s = { ...settings, ...overrides };
  const query = new URLSearchParams();
  if (s.season !== undefined) query.set("season", String(s.season));
  // This round's game round stands on its own: the projection round only picks its default.
  const roundGame = s.view === "round" && s.game !== undefined;
  if (s.round !== undefined && !roundGame) query.set("round", String(s.round));
  if (s.view !== FANTASY_DEFAULTS.view) query.set("view", s.view);
  if (roundGame) query.set("game", String(s.game));
  if (s.view === "round" && s.layout !== FANTASY_DEFAULTS.layout) query.set("layout", s.layout);
  if (s.sort !== FANTASY_DEFAULTS.sort) query.set("sort", s.sort);
  if (s.position !== FANTASY_DEFAULTS.position) query.set("position", s.position);
  if (s.leagueSize !== FANTASY_DEFAULTS.leagueSize) query.set("league_size", String(s.leagueSize));
  for (const key of ["def", "mid", "ruc", "fwd", "flex", "bench"] as const) {
    if (s[key] !== FANTASY_DEFAULTS[key]) query.set(key, String(s[key]));
  }
  if (s.player) query.set("player", s.player);
  if (s.all) query.set("all", "1");
  if (s.q) query.set("q", s.q);
  if (s.draft) query.set("draft", "1");
  if (s.byes) query.set("byes", "1");
  if (s.basis !== FANTASY_DEFAULTS.basis) query.set("basis", s.basis);
  const text = query.toString();
  return text ? `/fantasy?${text}` : "/fantasy";
}

/** `/fantasy/list?...`: the pre-draft list keeps only the season, position, search and league settings. */
export function listHref(settings: FantasyParams, overrides: Partial<FantasyParams> = {}): string {
  const s = { ...settings, ...overrides };
  const query = new URLSearchParams();
  // No season: the list is always the latest season's.
  if (s.position !== FANTASY_DEFAULTS.position) query.set("position", s.position);
  if (s.leagueSize !== FANTASY_DEFAULTS.leagueSize) query.set("league_size", String(s.leagueSize));
  for (const key of ["def", "mid", "ruc", "fwd", "flex", "bench"] as const) {
    if (s[key] !== FANTASY_DEFAULTS[key]) query.set(key, String(s[key]));
  }
  if (s.q) query.set("q", s.q);
  if (s.basis !== FANTASY_DEFAULTS.basis) query.set("basis", s.basis);
  const text = query.toString();
  return text ? `/fantasy/list?${text}` : "/fantasy/list";
}

/** The number a sort orders by; null when the player has none. */
export function sortValue(row: FantasyPlayerRow, sort: FantasySort): number | null {
  switch (sort) {
    case "avg": return row.expected_season_avg;
    case "total": return row.expected_season_total;
    case "vorp": return row.vorp;
    case "last": return row.last_season_avg ?? null;
    case "hundred": return row.p_avg_100 ?? null;
    case "games": return row.expected_games_remaining;
    case "next": return row.chance_next;
  }
}

/** A copy ordered highest first under the sort, players without a value last (ties keep their order). */
export function sortRows(rows: FantasyPlayerRow[], sort: FantasySort): FantasyPlayerRow[] {
  return rows
    .map((row, index) => ({ row, index, value: sortValue(row, sort) }))
    .sort((a, b) => {
      if (a.value === null || b.value === null) {
        return a.value === b.value ? a.index - b.index : a.value === null ? 1 : -1;
      }
      return b.value - a.value || a.index - b.index;
    })
    .map((x) => x.row);
}

const MIN_TIER = 8;
const MAX_TIER = 25;
const NEIGHBOURS = 10;
const FORCED_WINDOW = 10;
const EPSILON = 1e-9;
// An exceptional drop ends a tier early: 3x the local median gap and at least 3 points (60 for totals), from 3 players.
const EXCEPTIONAL_MIN_TIER = 3;
const EXCEPTIONAL_FACTOR = 3;

function median(xs: number[]): number {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** A tier's end: the index (into the sorted values) after which it ends, the drop to the next value, and whether the
 * cut is soft (forced by the size cap where no real drop remains). */
export type TierCut = { index: number; drop: number; soft: boolean };

/** A value as the board prints it (whole for totals, one decimal otherwise), so cuts never split equal-looking rows. */
function shown(value: number, sort: FantasySort): number {
  return sort === "total" ? Math.round(value) : Math.round(value * 10);
}

/**
 * Where the tiers end, in `values` sorted highest first. A break needs a gap of at least twice the median gap of the
 * ~20 gaps around it and at least a minimum gap (20 for totals, 1.0 otherwise), and a tier never has fewer than 8
 * players (an earlier break waits). An exceptional gap (3x the local median and at least 60 for totals, 3 otherwise)
 * breaks from 3 players. A tier reaching 25 is cut at the largest gap among its last 10 rows (the latest of equal
 * gaps), never between values equal as printed; that cut is soft unless its gap reaches the minimum.
 */
export function tierCuts(values: number[], sort: FantasySort): TierCut[] {
  if (!TIERED_SORTS.includes(sort)) return [];
  const minGap = sort === "total" ? 20 : 1.0;
  const bigGap = sort === "total" ? 60 : 3.0;
  const gaps = values.slice(0, -1).map((v, i) => v - values[i + 1]);
  const differs = (i: number) => shown(values[i], sort) !== shown(values[i + 1], sort);
  const cuts: TierCut[] = [];
  let start = 0;
  for (let i = 0; i < gaps.length; i++) {
    const size = i - start + 1;
    const local = median(gaps.slice(Math.max(0, i - NEIGHBOURS), Math.min(gaps.length, i + NEIGHBOURS + 1)));
    const natural = size >= MIN_TIER && gaps[i] >= minGap - EPSILON && gaps[i] >= 2 * local - EPSILON;
    const exceptional = size >= EXCEPTIONAL_MIN_TIER && gaps[i] >= bigGap - EPSILON
      && gaps[i] >= EXCEPTIONAL_FACTOR * local - EPSILON;
    if ((natural || exceptional) && differs(i)) {
      cuts.push({ index: i, drop: gaps[i], soft: false });
      start = i + 1;
    } else if (size >= MAX_TIER) {
      let best = -1;
      for (let j = Math.max(start, i - FORCED_WINDOW + 1); j <= i; j++) {
        if (differs(j) && (best < 0 || gaps[j] >= gaps[best] - EPSILON)) best = j;
      }
      // Every row in the window prints the same: the tier runs on until one doesn't.
      if (best < 0) continue;
      cuts.push({ index: best, drop: gaps[best], soft: gaps[best] < minGap - EPSILON });
      start = best + 1;
    }
  }
  return cuts;
}

/** Indices after which a tier ends (see `tierCuts`). */
export function tierBreaks(values: number[], sort: FantasySort): number[] {
  return tierCuts(values, sort).map((c) => c.index);
}

export const SORT_NAMES: Record<FantasySort, string> = {
  avg: "season average", total: "season total", vorp: "VORP", last: "last season's average",
  hundred: "chance of averaging 100+", games: "expected games",
  next: "chance of playing the next game",
};

export type BoardGroup = { label: string; rows: FantasyPlayerRow[]; start: number };

/** The sorted rows split into tiers ("Tier 1", "Tier 2", ...) where the sort metric drops away; players without a value come last. */
export function boardGroups(rows: FantasyPlayerRow[], sort: FantasySort): BoardGroup[] {
  const values = rows.map((r) => sortValue(r, sort)).filter((v): v is number => v !== null);
  // Games and next-game chance aren't tiered: one unlabelled group, then the players without a value.
  if (!TIERED_SORTS.includes(sort)) {
    const out: BoardGroup[] = [{ label: "", rows: rows.slice(0, values.length), start: 0 }];
    if (values.length < rows.length) {
      out.push({ label: `No ${SORT_NAMES[sort]}`, rows: rows.slice(values.length), start: values.length });
    }
    return out.filter((g) => g.rows.length > 0);
  }
  const out: BoardGroup[] = [];
  let start = 0;
  for (const end of [...tierCuts(values, sort).map((c) => c.index), values.length - 1]) {
    if (end < start) continue;
    out.push({ label: `Tier ${out.length + 1}`, rows: rows.slice(start, end + 1), start });
    start = end + 1;
  }
  if (start < rows.length) {
    out.push({ label: `No ${SORT_NAMES[sort]}`, rows: rows.slice(start), start });
  }
  return out;
}

/**
 * Draft mode's taken players shown in place: each goes into the tier his value falls in (the first tier whose lowest
 * available value is at or below his; else the last), after available players of equal value. Tiers are cut on the
 * available players only. `start` is recounted over the rows shown.
 */
export function mergeTaken(groups: BoardGroup[], taken: FantasyPlayerRow[], sort: FantasySort): BoardGroup[] {
  if (taken.length === 0) return groups;
  const out = groups.length > 0 ? groups.map((g) => ({ ...g, rows: [...g.rows] })) : [{ label: "", rows: [], start: 0 }];
  const lows = out.map((g) => Math.min(...g.rows.map((r) => sortValue(r, sort)).filter((v): v is number => v !== null)));
  for (const t of sortRows(taken, sort)) {
    const v = sortValue(t, sort);
    let gi = v === null ? -1 : lows.findIndex((low) => v >= low);
    if (gi < 0) gi = out.length - 1;
    const rows = out[gi].rows;
    const at = v === null ? rows.length : rows.findIndex((r) => {
      const rv = sortValue(r, sort);
      return rv === null || rv < v;
    });
    rows.splice(at < 0 ? rows.length : at, 0, t);
  }
  let start = 0;
  return out.map((g) => {
    const group = { ...g, start };
    start += g.rows.length;
    return group;
  });
}

/** The Export CSV link for the board's settings (no open player, no Show all: export has every row). */
export function fantasyExportHref(params: FantasyParams): string {
  return fantasyHref(params, { player: undefined, all: false, byes: undefined }).replace(/^\/fantasy/, "/fantasy/export");
}

/** "drop 1.8" (whole points for totals). */
export type BoardSort = "avg" | "total" | "vorp";
export type BoardPosition = Exclude<FantasyPosition, "ALL">;
export type BoardQuery = {
  sort: BoardSort; position?: BoardPosition; league_size: number;
  def: number; mid: number; ruc: number; fwd: number; flex?: number; bench: number; basis?: VorpBasis;
};

/**
 * The page settings as `/api/fantasy/players` params. The API orders by average, total and VORP only (the page sorts
 * last season's average, the chance of 100+, games and next-game chance itself, so it asks for the default order) and has no "ALL" position.
 */
export function boardQuery(settings: FantasyParams): BoardQuery {
  const { leagueSize, def, mid, ruc, fwd, flex, bench, basis } = settings;
  const query: BoardQuery = {
    sort: settings.sort === "total" || settings.sort === "vorp" ? settings.sort : "avg", league_size: leagueSize, def, mid, ruc, fwd, bench,
  };
  if (flex > 0) query.flex = flex;
  if (settings.position !== "ALL") query.position = settings.position;
  if (basis !== FANTASY_DEFAULTS.basis) query.basis = basis;
  return query;
}

/** A stored projection round's name: -1 is the pre-season projection, 0 the Opening Round. */
export function roundLabel(round: number): string {
  if (round === -1) return "Pre-season";
  if (round === 0) return "Opening Round";
  return `Round ${round}`;
}

export type Scale = { min: number; max: number };

/** The board's range-bar scale unless a row on show runs past it. */
export const BOARD_SCALE: Scale = { min: 20, max: 140 };

/**
 * The shared range-bar scale for the rows on show: 20 to 140, widened to tens only when a row's 10th percentile falls
 * below 20 or its 90th passes 140, so no bar is ever cut off (and the scale stays put as "Show all" adds rows).
 */
export function boardScale(rows: Pick<FantasyPlayerRow, "season_avg_p10" | "season_avg_p90">[]): Scale {
  let { min, max } = BOARD_SCALE;
  for (const r of rows) {
    if (r.season_avg_p10 === null || r.season_avg_p90 === null) continue;
    min = Math.min(min, Math.floor(r.season_avg_p10 / 10) * 10);
    max = Math.max(max, Math.ceil(r.season_avg_p90 / 10) * 10);
  }
  return { min, max };
}

/**
 * Positions on a range bar as percentages (0-100) of its width; `openLow` when the 10th percentile is below the scale
 * (the band is clipped there and drawn without a left end). Null when the player has no range.
 */
export function rangeGeometry(
  row: Pick<FantasyPlayerRow, "season_avg_p10" | "season_avg_p90" | "expected_season_avg">,
  scale: Scale,
): { low: number; high: number; expected: number; openLow: boolean } | null {
  if (row.season_avg_p10 === null || row.season_avg_p90 === null || row.expected_season_avg === null) return null;
  const span = scale.max - scale.min;
  const pct = (v: number) => Math.min(100, Math.max(0, ((v - scale.min) / span) * 100));
  return {
    low: pct(row.season_avg_p10), high: pct(row.season_avg_p90), expected: pct(row.expected_season_avg),
    openLow: row.season_avg_p10 < scale.min,
  };
}

/** Points above replacement, signed to one decimal with a true minus: 3.24 -> "+3.2", -3.24 -> "−3.2". */
export function formatVorp(vorp: number): string {
  const rounded = Math.round(vorp * 10) / 10;
  if (rounded === 0) return "0.0";
  return `${rounded < 0 ? "−" : "+"}${Math.abs(rounded).toFixed(1)}`;
}

/**
 * A chance of playing as a percentage that never rounds a possibility to 0% or 100% ("–" for no chance, as the
 * ladder's chances); "—" when unknown (the board's mark for a missing value).
 */
export function formatChance(p: number | null): string {
  return p === null ? "—" : chance(p);
}

/** How many characters of a name fit the pinned name column on phones. */
// Characters of whole name that fit the phone's pinned column beside the details toggle at 14px.
export const PHONE_NAME_BUDGET = 9;

/**
 * A player's name for the phone's pinned column: the whole name when it fits the budget, else his first initial and
 * the rest ("Jordan Dawson" -> "J. Dawson", "Jordan De Goey" -> "J. De Goey"). Never cut with an ellipsis; a long
 * surname may wrap instead.
 */
export function shortName(name: string, budget = PHONE_NAME_BUDGET): string {
  const trimmed = name.trim();
  const space = trimmed.indexOf(" ");
  if (trimmed.length <= budget || space < 1) return trimmed;
  return `${trimmed[0]}. ${trimmed.slice(space + 1).trim()}`;
}

export function positionTags(row: Pick<FantasyPlayerRow, "positions">): string[] {
  return row.positions;
}

const STATUS_LABELS: Record<string, string> = {
  selected: "Selected", bench: "Bench", emergency: "Emergency", expected: "Expected",
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

/** The nine counted stats with their AFL Fantasy points per count. */
export const STAT_ROWS = [
  { key: "kicks", label: "Kicks", weight: 3 },
  { key: "handballs", label: "Handballs", weight: 2 },
  { key: "marks", label: "Marks", weight: 3 },
  { key: "tackles", label: "Tackles", weight: 4 },
  { key: "frees_for", label: "Frees for", weight: 1 },
  { key: "frees_against", label: "Frees against", weight: -3 },
  { key: "hitouts", label: "Hitouts", weight: 1 },
  { key: "goals", label: "Goals", weight: 6 },
  { key: "behinds", label: "Behinds", weight: 1 },
] as const;

/** `count × weight = subtotal` for each stat of an estimate, and the total (the expected score). */
export function workingRows(stats: Record<string, number>): {
  rows: { label: string; count: number; weight: number; subtotal: number }[];
  total: number;
} {
  const rows = STAT_ROWS.map(({ key, label, weight }) => {
    const count = stats[key] ?? 0;
    return { label, count, weight, subtotal: count * weight };
  });
  return { rows, total: rows.reduce((sum, r) => sum + r.subtotal, 0) };
}

/** Wash step of a chance of playing for the round strip: 0 (under 5%) then <40%, <70%, <90%, 90%+. */
export function chanceStep(p: number): 0 | 1 | 2 | 3 | 4 {
  if (p < 0.05) return 0;
  if (p < 0.4) return 1;
  if (p < 0.7) return 2;
  if (p < 0.9) return 3;
  return 4;
}

/** One cell of the rest-of-season strip. */
export type StripCell = {
  round: number;
  kind: "projected" | "bye" | "injured" | "played" | "none";
  opponent: string | null; // AFL Tables name
  home: boolean | null; // his club at home ("vs"), away ("@"); null when unknown
  expected: number | null; // the model's expected score if he plays
  chance: number; // chance of playing
  score: number | null; // actual score (backtest seasons)
};

/**
 * The rounds after `boardRound`, one cell each. Live: the stored round projections (a bye; a round outlined as injured
 * when he is on the injury list and the projection gives him under 5% for it). Backtest seasons store none, so the rest of the
 * season is what happened: his score in each round he played, "none" for a round without one.
 */
export function stripCells(
  detail: Pick<FantasyPlayerDetail, "rounds" | "games">, boardRound: number, injury: InjuryNote | null | undefined,
  source: Source,
): StripCell[] {
  if (source === "live") {
    const ahead = detail.rounds.filter((r) => r.round > boardRound);
    return ahead.map((r: FantasyRoundRow) => {
      const base = { round: r.round, opponent: r.opponent, home: r.home ?? null, expected: r.expected_score,
        chance: r.chance_of_playing, score: null };
      if (r.bye) return { ...base, kind: "bye" };
      const injured = injury != null && r.chance_of_playing < 0.05;
      return { ...base, kind: injured ? "injured" : "projected" };
    });
  }
  const played = detail.games.filter((g) => g.round > boardRound);
  if (played.length === 0) return [];
  const byRound = new Map(played.map((g) => [g.round, g]));
  const last = Math.max(...played.map((g) => g.round));
  const cells: StripCell[] = [];
  for (let r = boardRound + 1; r <= last; r++) {
    const g = byRound.get(r);
    const score = g?.fantasy_points ?? null;
    cells.push({ round: r, kind: score === null ? "none" : "played", opponent: g?.opponent ?? null, home: g?.home ?? null,
      expected: null,
      chance: score === null ? 0 : 1, score });
  }
  return cells;
}

/** "vs" when his club is at home, "@" away, "" when unknown (as This round's Opp column). */
export function venueMark(home: boolean | null | undefined): string {
  return home === true ? "vs" : home === false ? "@" : "";
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Hamstring · 2–3 weeks (injury list, 18 Mar)": an injury list entry as one line (ranges with an en dash). */
export function injuryText(note: InjuryNote): string {
  const [, month, day] = note.updated_date.split("-").map(Number);
  const ret = note.estimated_return.replace(/(\d)\s*-\s*(\d)/g, "$1–$2");
  return `${note.injury} · ${ret} (injury list, ${day} ${SHORT_MONTHS[month - 1]})`;
}

/** "Round 5 vs Carlton: expected 98, 92% chance" ("at Carlton" away): what a strip cell says to a screen reader. */
export function stripCellText(cell: StripCell, clubName: (aflTablesName: string) => string): string {
  const name = roundLabel(cell.round);
  const v = cell.opponent ? ` ${cell.home === false ? "at" : "vs"} ${clubName(cell.opponent)}` : "";
  switch (cell.kind) {
    case "bye": return `${name}: bye`;
    case "injured": return `${name}${v}: injured, not expected to play`;
    case "played": return `${name}${v}: scored ${cell.score}`;
    case "none": return `${name}: no game`;
    case "projected":
      return `${name}${v}: expected ${cell.expected === null ? "—" : Math.round(cell.expected)}, `
        + `${formatChance(cell.chance)} chance`;
  }
}

export type HistoryStep = { after: number; x0: number; x1: number; avg: number; p10: number; p90: number };

/**
 * Layout of the season chart, in rounds (x) and points (y): the rounds shown (`lo`..`hi`), each projection's step
 * (from just after its round, the pre-season one from the start, to the next projection or the chart's end), each
 * scored game's dot, and the points axis (rounded out to 20s) with its ticks.
 */
export function historyGeometry(
  history: FantasyHistoryRow[], games: FantasyGameRow[], rounds: Pick<FantasyRoundRow, "round">[],
): {
  lo: number; hi: number; steps: HistoryStep[]; dots: { round: number; points: number }[];
  yMin: number; yMax: number; ticks: number[];
} {
  const known = history.filter((h): h is FantasyHistoryRow & Record<
    "expected_season_avg" | "season_avg_p10" | "season_avg_p90", number> =>
    h.expected_season_avg !== null && h.season_avg_p10 !== null && h.season_avg_p90 !== null);
  const dots = games.filter((g) => g.fantasy_points !== null)
    .map((g) => ({ round: g.round, points: g.fantasy_points as number }));
  const roundsSeen = [...games.map((g) => g.round), ...rounds.map((r) => r.round),
    ...known.filter((h) => h.after_round >= 0).map((h) => h.after_round)];
  const lo = roundsSeen.length ? Math.min(...roundsSeen) : 0;
  const hi = roundsSeen.length ? Math.max(lo, ...roundsSeen) : lo;
  const start = (after: number) => (after < lo ? lo - 0.5 : after + 0.5);
  const steps = known.map((h, i) => ({
    after: h.after_round,
    x0: start(h.after_round),
    x1: i + 1 < known.length ? start(known[i + 1].after_round) : Math.max(hi + 0.5, start(h.after_round) + 1),
    avg: h.expected_season_avg, p10: h.season_avg_p10, p90: h.season_avg_p90,
  }));
  const values = [...steps.flatMap((s) => [s.p10, s.p90]), ...dots.map((d) => d.points)];
  const low = values.length ? Math.min(...values) : 40;
  const high = values.length ? Math.max(...values) : 140;
  let yMin = Math.floor(low / 20) * 20;
  let yMax = Math.ceil(high / 20) * 20;
  if (yMax - yMin < 40) yMax = yMin + 40;
  const step = yMax - yMin > 100 ? 40 : 20;
  yMin = Math.floor(yMin / step) * step;
  yMax = Math.ceil(yMax / step) * step;
  const ticks: number[] = [];
  for (let t = yMin; t <= yMax; t += step) ticks.push(t);
  return { lo, hi, steps, dots, yMin, yMax, ticks };
}

/**
 * The order to look for the round view's default round in: the rounds after the board's projection round, earliest
 * first (the next round with estimates), then the earlier ones, latest first (else the latest).
 */
export function gameRoundCandidates(rounds: number[], boardRound: number): number[] {
  const sorted = [...rounds].sort((a, b) => a - b);
  return [...sorted.filter((r) => r > boardRound), ...sorted.filter((r) => r <= boardRound).reverse()];
}

/** The latest stored projection round before a game round (the projection the round's games follow). */
export function projectionBefore(rounds: number[], gameRound: number): number {
  const before = rounds.filter((r) => r < gameRound);
  return before.length ? Math.max(...before) : Math.min(...rounds, -1);
}

export type RoundGroup = {
  fixture: FantasyFixture;
  home: FantasyEstimate[];
  away: FantasyEstimate[];
  /** A club whose every estimate is "expected": its team isn't named, so these are its recent players. */
  homeNotNamed: boolean;
  awayNotNamed: boolean;
  /** Neither team named. */
  notNamed: boolean;
};

const unnamed = (rows: FantasyEstimate[]) => rows.length > 0 && rows.every((g) => g.status === "expected");

/**
 * A row's status tag: INT (the team sheet's own word for the interchange bench) and Emergency always (Selected is the
 * norm, so untagged); Expected only when his club's team isn't named while the other club's is (when neither is, the
 * game says so once).
 */
export function statusTag(status: string, clubNotNamed: boolean, otherNotNamed: boolean): string | null {
  if (status === "bench") return "INT";
  if (status === "emergency") return statusLabel(status);
  if (status === "expected" && clubNotNamed && !otherNotNamed) return statusLabel(status);
  return null;
}

const byScore = (a: FantasyEstimate, b: FantasyEstimate) =>
  b.expected_score - a.expected_score || (a.name ?? "").localeCompare(b.name ?? "");

export type RoundListRow = {
  estimate: FantasyEstimate; fixture: FantasyFixture; side: "home" | "away"; status: string | null;
};

/**
 * Every player in the round as one list, highest expected score first (then by name), each with his game and status
 * tag (as the games view tags him).
 */
export function roundList(groups: RoundGroup[]): RoundListRow[] {
  const rows: RoundListRow[] = [];
  for (const g of groups) {
    for (const side of ["home", "away"] as const) {
      const [mine, other] = side === "home" ? [g.homeNotNamed, g.awayNotNamed] : [g.awayNotNamed, g.homeNotNamed];
      for (const estimate of g[side]) {
        rows.push({ estimate, fixture: g.fixture, side, status: statusTag(estimate.status, mine, other) });
      }
    }
  }
  return rows.sort((a, b) => byScore(a.estimate, b.estimate));
}

/** Each fixture (in the API's start-time order) with its estimates split by club, highest expected score first. */
export function groupRound(data: Pick<FantasyRound, "fixtures" | "games">): RoundGroup[] {
  return data.fixtures.map((fixture) => {
    const games = data.games.filter((g) => g.fixture_id === fixture.fixture_id);
    const home = games.filter((g) => g.team === fixture.home).sort(byScore);
    const away = games.filter((g) => g.team === fixture.away).sort(byScore);
    const homeNotNamed = unnamed(home);
    const awayNotNamed = unnamed(away);
    return { fixture, home, away, homeNotNamed, awayNotNamed, notNamed: homeNotNamed && awayNotNamed };
  });
}

type Slot = { narrow: number; wide: number };
export type RoundGridLayout = {
  heads: { home: Slot; away: Slot }; home: Slot[]; away: Slot[]; panel: Slot | null;
};

/**
 * Grid rows of a game's two columns. Narrow (phones): one column, the home head and rows, then the away head and rows.
 * Wide: heads on row 1, the two clubs' rows paired. An open player's panel takes the row after his (spanning both
 * columns when wide) and everything below moves down one.
 */
export function roundGrid(
  homeRows: number, awayRows: number, open: { side: "home" | "away"; index: number } | null,
): RoundGridLayout {
  const home = Array.from({ length: homeRows }, (_, i) => ({ narrow: 2 + i, wide: 2 + i }));
  const away = Array.from({ length: awayRows }, (_, i) => ({ narrow: homeRows + 3 + i, wide: 2 + i }));
  const heads = { home: { narrow: 1, wide: 1 }, away: { narrow: homeRows + 2, wide: 1 } };
  if (open === null) return { heads, home, away, panel: null };
  const at = (open.side === "home" ? home : away)[open.index];
  const panel = { narrow: at.narrow + 1, wide: at.wide + 1 };
  const shift = (s: Slot): Slot => ({
    narrow: s.narrow >= panel.narrow ? s.narrow + 1 : s.narrow, wide: s.wide >= panel.wide ? s.wide + 1 : s.wide,
  });
  return {
    heads: { home: shift(heads.home), away: shift(heads.away) },
    home: home.map(shift), away: away.map(shift), panel,
  };
}

/** One range scale for a round's estimates: 0 to the largest 90th percentile rounded up to tens. */
export function roundScale(games: Pick<FantasyEstimate, "p90">[]): Scale {
  const hi = games.reduce((m, g) => Math.max(m, g.p90), 0);
  return { min: 0, max: Math.max(10, Math.ceil(hi / 10) * 10) };
}
