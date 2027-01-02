// AFL Fantasy Classic prices (/fantasy/classic/prices; spec 2027-01-01-fantasy-classic-foundation): URL params, sorting and
// CSV. Pure.
import type { ClassicBoard, ClassicPlayer } from "@/lib/api";
import { toCsv } from "@/lib/draft/csv";
import { matchesSearch, SEARCH_MAX } from "@/lib/fantasy";
import { team } from "@/lib/teams";

export const CLASSIC_PATH = "/fantasy/classic/prices";
export const CLASSIC_POSITIONS = ["DEF", "MID", "RUC", "FWD"] as const;
export type ClassicPosition = (typeof CLASSIC_POSITIONS)[number];
export const CLASSIC_SORTS = [
  "player", "price", "last", "pricedat", "avg", "value", "games", "be", "owned", "ahead0", "ahead1",
] as const;
export type ClassicSort = (typeof CLASSIC_SORTS)[number];
export type ClassicParams = {
  sort: ClassicSort; dir: "asc" | "desc"; pos?: ClassicPosition; q?: string; limit: number;
};
/** Rows drawn at first; Show more adds as many again. A search shows every match. */
export const CLASSIC_PAGE = 200;
const LIMIT_MAX = 2000;

type Raw = Record<string, string | string[] | undefined>;

export function parseClassicParams(raw: Raw): ClassicParams {
  const one = (key: string) => {
    const v = raw[key];
    return Array.isArray(v) ? v[0] : v;
  };
  const sort = CLASSIC_SORTS.find((s) => s === one("sort")) ?? "price";
  const n = Number(one("limit"));
  const out: ClassicParams = {
    sort, dir: one("dir") === "asc" ? "asc" : "desc",
    limit: n >= CLASSIC_PAGE && n <= LIMIT_MAX && n % CLASSIC_PAGE === 0 ? n : CLASSIC_PAGE,
  };
  const pos = CLASSIC_POSITIONS.find((p) => p === one("pos"));
  if (pos) out.pos = pos;
  const q = one("q")?.trim().slice(0, SEARCH_MAX);
  if (q) out.q = q;
  return out;
}

/** The query string with `overrides`, defaults left out; anything but the limit draws the first page again. */
function query(params: ClassicParams, overrides: Partial<ClassicParams>): string {
  const next = { ...params, ...overrides };
  if (!("limit" in overrides) && Object.keys(overrides).length > 0) next.limit = CLASSIC_PAGE;
  const q = new URLSearchParams();
  if (next.pos) q.set("pos", next.pos);
  if (next.q) q.set("q", next.q);
  if (next.sort !== "price") q.set("sort", next.sort);
  if (next.dir !== "desc") q.set("dir", next.dir);
  if (next.limit !== CLASSIC_PAGE) q.set("limit", String(next.limit));
  const s = q.toString();
  return s ? `?${s}` : "";
}
export const classicHref = (params: ClassicParams, overrides: Partial<ClassicParams>) =>
  CLASSIC_PATH + query(params, overrides);
export const classicExportHref = (params: ClassicParams) =>
  `${CLASSIC_PATH}/export${query(params, { limit: CLASSIC_PAGE })}`;

function key(p: ClassicPlayer, sort: ClassicSort): number | string | null {
  switch (sort) {
    case "player": return p.name;
    case "price": return p.price;
    case "last": return p.last_change;
    case "pricedat": return p.priced_at;
    case "avg": return p.avg;
    case "value": return p.value;
    case "games": return p.games;
    case "be": return p.breakeven;
    case "owned": return p.owned ?? null;
    case "ahead0": return p.ahead[0]?.change ?? null;
    case "ahead1": return p.ahead[1]?.change ?? null;
  }
}

/**
 * The settings as the board is drawn: a sort whose column nobody has a figure for (the pipeline switches breakevens,
 * values and projected prices off when real prices disagree with its formula) falls back to price, highest first.
 */
export function shownParams(players: ClassicPlayer[], params: ClassicParams): ClassicParams {
  if (players.some((p) => key(p, params.sort) !== null)) return params;
  return { ...params, sort: "price", dir: "desc" };
}

/** The players the URL asks for, in its order; a missing figure is always last, ties by name. */
export function classicRows(players: ClassicPlayer[], params: ClassicParams): ClassicPlayer[] {
  const { sort, dir } = shownParams(players, params);
  const sign = dir === "asc" ? 1 : -1;
  return players
    .filter((p) => (!params.pos || p.positions.includes(params.pos)) && (!params.q || matchesSearch(p.name, params.q)))
    .sort((a, b) => {
      const [ka, kb] = [key(a, sort), key(b, sort)];
      if (ka === null || kb === null) return ka === kb ? a.name.localeCompare(b.name) : ka === null ? 1 : -1;
      const diff = typeof ka === "string" || typeof kb === "string" ? String(ka).localeCompare(String(kb)) : ka - kb;
      return sign * diff || a.name.localeCompare(b.name);
    });
}

const thousands = (n: number) => Math.round(n / 1000);

/** "$540k", "$1.112m". */
export function money(n: number): string {
  const k = thousands(n);
  return k >= 1000 ? `$${(k / 1000).toFixed(3)}m` : `$${k}k`;
}

/** "▲ $40k", "▼ $12k"; "–" when it rounds to nothing (the form ChangeValue colours). */
export function moneyChange(n: number): string {
  const k = thousands(n);
  return k === 0 ? "–" : `${k > 0 ? "▲" : "▼"} $${Math.abs(k)}k`;
}

/** "34%", "0.4%": the share of teams that have him. */
export const owned = (n: number): string => (n >= 10 || n === 0 ? `${Math.round(n)}%` : `${n.toFixed(1)}%`);

const fixed = (n: number | null) => (n === null ? "" : n.toFixed(1));

export function classicCsv(board: ClassicBoard, players: ClassicPlayer[]): string {
  return toCsv([
    ["player", "team", "positions", "price", "priced_at", "avg", "value", "games", "breakeven", "last_change", "owned",
      ...board.ahead.flatMap((r) => [`price_r${r}`, `change_r${r}`, `low_r${r}`, `high_r${r}`])],
    ...players.map((p) => [
      p.name, team(p.team).name, p.positions.join("/"), p.price, fixed(p.priced_at), fixed(p.avg), fixed(p.value),
      fixed(p.games),
      p.breakeven === null ? "" : Math.round(p.breakeven), p.last_change ?? "", fixed(p.owned ?? null),
      ...board.ahead.flatMap((_, i): (string | number)[] => {
        const a = p.ahead[i];
        return a ? [a.price, a.change, a.low, a.high].map((n) => thousands(n) * 1000) : ["", "", "", ""];
      }),
    ]),
  ]);
}
