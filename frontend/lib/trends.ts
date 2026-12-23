import type { TrendDriver, TrendRow } from "@/lib/api";
import { POSITIONS, SEARCH_MAX } from "@/lib/fantasy";

export const TREND_VIEWS = ["movers", "points", "role", "stats"] as const;
export type TrendView = (typeof TREND_VIEWS)[number];
export type TrendDirection = "up" | "down";
export const TREND_WINDOWS = [3, 5, 8] as const;
export const DEFAULT_WINDOW = 5;
export const PAGE = 30;
export const ROLE_MEASURES = ["time_on_ground", "cba_share", "kick_in_share", "hitout_share"] as const;
export const STAT_MEASURES = [
  "disposals", "kicks", "handballs", "marks", "tackles", "contested_possessions", "clearances", "inside_50s",
  "metres_gained", "intercepts", "goals",
] as const;
const VIEW_MEASURES: Record<Exclude<TrendView, "movers">, readonly string[]> = {
  points: ["fantasy_points"], role: ROLE_MEASURES, stats: STAT_MEASURES,
};
export const DEFAULT_MEASURE: Record<Exclude<TrendView, "movers">, string> = {
  points: "fantasy_points", role: "cba_share", stats: "disposals",
};

export const VIEW_LABELS: Record<TrendView, string> = {
  movers: "Biggest movers", points: "Points", role: "Role", stats: "Stats",
};
export const MEASURE_LABELS: Record<string, string> = {
  fantasy_points: "Points", time_on_ground: "Time on ground", cba_share: "CBA share", kick_in_share: "Kick-in share",
  hitout_share: "Hitout share", disposals: "Disposals", kicks: "Kicks", handballs: "Handballs", marks: "Marks",
  tackles: "Tackles", contested_possessions: "Contested possessions", clearances: "Clearances",
  inside_50s: "Inside 50s", metres_gained: "Metres gained", intercepts: "Intercepts", goals: "Goals",
};

export type TrendsParams = {
  season?: number; round?: number; view: TrendView; measure?: string; direction: TrendDirection;
  window: number; position: (typeof POSITIONS)[number]; q?: string; limit: number;
};

type Raw = Record<string, string | string[] | undefined>;
const one = (raw: Raw, key: string) => {
  const v = raw[key];
  return Array.isArray(v) ? v[0] : v;
};
const int = (v: string | undefined) => (v !== undefined && /^-?\d+$/.test(v) ? Number(v) : undefined);

export function parseTrendsParams(raw: Raw): TrendsParams {
  const view = (TREND_VIEWS as readonly string[]).includes(one(raw, "view") ?? "")
    ? (one(raw, "view") as TrendView) : "movers";
  const measure = one(raw, "measure");
  const window = int(one(raw, "window"));
  const position = (one(raw, "position") ?? "").toUpperCase();
  const limit = int(one(raw, "limit"));
  const q = one(raw, "q")?.trim().slice(0, SEARCH_MAX);
  const round = int(one(raw, "round"));
  const out: TrendsParams = {
    view,
    direction: one(raw, "direction") === "down" ? "down" : "up",
    window: window !== undefined && (TREND_WINDOWS as readonly number[]).includes(window) ? window : DEFAULT_WINDOW,
    position: (POSITIONS as readonly string[]).includes(position) ? (position as TrendsParams["position"]) : "ALL",
    limit: limit !== undefined && limit >= PAGE && limit <= 500 && limit % PAGE === 0 ? limit : PAGE,
  };
  const season = int(one(raw, "season"));
  if (season !== undefined) out.season = season;
  if (round !== undefined && round >= -1) out.round = round;
  if (view !== "movers" && measure && VIEW_MEASURES[view].includes(measure)) out.measure = measure;
  if (q) out.q = q;
  return out;
}

/** The page's URL with `overrides`; defaults are left out. Changing the view drops the measure; changing anything
 * but the limit resets "Show more". */
export function trendsHref(params: TrendsParams, overrides: Partial<TrendsParams>): string {
  const next: TrendsParams = { ...params, ...overrides };
  if (overrides.view !== undefined && overrides.view !== params.view && !("measure" in overrides)) {
    next.measure = undefined;
  }
  if (!("limit" in overrides) && Object.keys(overrides).length > 0) next.limit = PAGE;
  const q = new URLSearchParams();
  if (next.season !== undefined) q.set("season", String(next.season));
  if (next.round !== undefined) q.set("round", String(next.round));
  if (next.view !== "movers") q.set("view", next.view);
  if (next.measure) q.set("measure", next.measure);
  if (next.direction !== "up") q.set("direction", next.direction);
  if (next.window !== DEFAULT_WINDOW) q.set("window", String(next.window));
  if (next.position !== "ALL") q.set("position", next.position);
  if (next.q) q.set("q", next.q);
  if (next.limit !== PAGE) q.set("limit", String(next.limit));
  const s = q.toString();
  return s ? `/fantasy/trends?${s}` : "/fantasy/trends";
}

export const rankingsPlayerHref = (season: number, round: number, playerId: string) =>
  `/fantasy?season=${season}&round=${round}&player=${encodeURIComponent(playerId)}`;

const DASH = "—";
const SHARES = new Set(["cba_share", "kick_in_share", "hitout_share"]);

export function formatMeasure(measure: string, value: number | null): string {
  if (value === null) return DASH;
  if (SHARES.has(measure)) return `${Math.round(value * 100)}%`;
  if (measure === "time_on_ground") return `${Math.round(value)}%`;
  if (measure === "metres_gained") return Math.round(value).toLocaleString("en-AU");
  return value.toFixed(1);
}

/** A change for a gap column: shares and TOG as whole percentage points ("+46", the header says "% points"; never
 * "pts", which on a Fantasy page reads as fantasy points), others to 1 decimal. */
export function formatGap(measure: string, value: number | null): string {
  if (value === null) return DASH;
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  const size = Math.abs(value);
  if (SHARES.has(measure)) return `${sign}${Math.round(size * 100)}`;
  if (measure === "time_on_ground") return `${sign}${Math.round(size)}`;
  if (measure === "metres_gained") return `${sign}${Math.round(size)}`;
  return `${sign}${size.toFixed(1)}`;
}

export function driverText(d: TrendDriver): string {
  return `${MEASURE_LABELS[d.measure] ?? d.measure} ${formatMeasure(d.measure, d.season)} → ${formatMeasure(d.measure, d.recent)}`;
}

/** Within this many points the projection sits on his season average: the model doesn't follow the trend. */
export const AGREE_TOLERANCE = 0.5;

/** True when the model's projection sits on the trend's side of his season average (by more than AGREE_TOLERANCE
 * points); a projection on the average itself means the model doesn't follow the trend (false); null without one. */
export function agrees(row: TrendRow, direction: TrendDirection): boolean | null {
  if (row.projected_avg === null || row.season_value === null) return null;
  if (Math.abs(row.projected_avg - row.season_value) < AGREE_TOLERANCE) return false;
  return direction === "up" ? row.projected_avg > row.season_value : row.projected_avg < row.season_value;
}
