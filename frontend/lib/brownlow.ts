// Display helpers for the Brownlow count sheet. Pure: no React, no fetching.
import type { BrownlowPlayer, BrownlowSheet } from "@/lib/api";
import { chance } from "@/lib/ladder";

/** Fluoro intensity step of a cell's expected votes: 0 empty, 1-3 lighter steps, 4 solid (shows the number). */
export function voteStep(expected: number): 0 | 1 | 2 | 3 | 4 {
  if (expected >= 2.5) return 4;
  if (expected >= 1.5) return 3;
  if (expected >= 0.5) return 2;
  if (expected >= 0.1) return 1;
  return 0;
}

/** The shared maximum of the range bars: the largest high (or actual total) rounded up to the next 10, at least 10. */
export function rangeScale(players: Pick<BrownlowPlayer, "high" | "actual_votes">[]): number {
  let top = 0;
  for (const p of players) top = Math.max(top, p.high, p.actual_votes ?? 0);
  return Math.max(10, Math.ceil(top / 10) * 10);
}

/** Positions on a range bar as percentages (0-100) of its width. `actual` is null until the season is counted. */
export function rangeGeometry(
  p: Pick<BrownlowPlayer, "low" | "high" | "expected_total" | "actual_votes">,
  max: number,
): { low: number; high: number; expected: number; actual: number | null } {
  const pct = (v: number) => (v / max) * 100;
  return {
    low: pct(p.low),
    high: pct(p.high),
    expected: pct(p.expected_total),
    actual: p.actual_votes === null ? null : pct(p.actual_votes),
  };
}

export function statusLabel(sheet: Pick<BrownlowSheet, "source">): "LIVE" | "BACKTEST" {
  return sheet.source === "live" ? "LIVE" : "BACKTEST";
}

/** True when some played game on the sheet is still waiting for its coaches votes (no estimate yet). */
export function awaitingVotes(sheet: Pick<BrownlowSheet, "players">): boolean {
  return sheet.players.some((p) => p.cells.some((c) => c.status === "awaiting"));
}

export function sheetSubline(sheet: Pick<BrownlowSheet, "season" | "round" | "simulations" | "counted">): string {
  const round = sheet.round === 0 ? "the Opening Round" : `Round ${sheet.round}`;
  const runs = sheet.simulations.toLocaleString("en-AU");
  const base = `The count as the model saw it after ${round}, from ${runs} simulated seasons.`;
  if (!sheet.counted) return base;
  return `${base} ${sheet.season} has been counted: actual votes are shown below each projection.`;
}

export type SheetSortKey = "so-far" | "expected" | "win" | "top3" | "actual" | "diff";
export type SheetSort = { key: SheetSortKey; dir: "desc" | "asc" };
export const SHEET_SORT_KEYS: SheetSortKey[] = ["so-far", "expected", "win", "top3", "actual", "diff"];

/** Validates the `sort` and `dir` URL params: unknown keys mean no sort; an unknown direction means largest first. */
export function parseSheetSort(sort: string | undefined, dir: string | undefined): SheetSort | undefined {
  const key = SHEET_SORT_KEYS.find((k) => k === sort);
  if (!key) return undefined;
  return { key, dir: dir === "asc" ? "asc" : "desc" };
}

/** Pressing a heading: the sorted one flips direction; another starts largest first. */
export function nextSheetSort(current: SheetSort | undefined, key: SheetSortKey): SheetSort {
  if (current?.key !== key) return { key, dir: "desc" };
  return { key, dir: current.dir === "desc" ? "asc" : "desc" };
}

const SORT_VALUE: Record<SheetSortKey, (p: BrownlowPlayer) => number | null> = {
  "so-far": (p) => p.votes_so_far,
  expected: (p) => p.expected_total,
  win: (p) => p.p_win ?? -1, // ineligible players sink when largest first
  top3: (p) => p.p_top3,
  actual: (p) => p.actual_votes,
  diff: (p) => (p.actual_votes === null ? null : p.actual_votes - p.expected_total),
};

/** Players ordered by a summary column; ties keep the given (API) order, and a missing actual or diff sorts last. */
export function sortPlayers<T extends BrownlowPlayer>(players: T[], sort: SheetSort | undefined): T[] {
  if (!sort) return players;
  const value = SORT_VALUE[sort.key];
  const sign = sort.dir === "desc" ? -1 : 1;
  return players
    .map((p, i) => ({ p, i, v: value(p) }))
    .sort((a, b) => {
      if (a.v === null || b.v === null) return a.v === b.v ? a.i - b.i : a.v === null ? 1 : -1;
      return sign * (a.v - b.v) || a.i - b.i;
    })
    .map((x) => x.p);
}

/** Players drawn at first, and added by "Show more" (`limit` in the URL): every row is 25 boxes, slow to scroll on phones. */
export const SHEET_PAGE = 25;
/** The most the sheet shows: the top 50 by projected total (the pipeline stores at least that many per round). */
export const SHEET_MAX = 50;

/** Validates the `limit` URL param: whole pages up to the most, else the first page. */
export function parseSheetLimit(raw: string | undefined): number {
  const n = raw !== undefined && /^\d+$/.test(raw) ? Number(raw) : SHEET_PAGE;
  return n >= SHEET_PAGE && n <= SHEET_MAX && n % SHEET_PAGE === 0 ? n : SHEET_PAGE;
}

/** The sheet as of `round`, optionally with the games list on `games`, a sort, more players, and a game to scroll to. */
export function sheetHref(p: {
  season: number; round: number; games?: number; player?: string; fixtureId?: string; sort?: SheetSort;
  limit?: number;
}): string {
  let href = `/brownlow?season=${p.season}&round=${p.round}`;
  if (p.games !== undefined) href += `&games=${p.games}`;
  if (p.player !== undefined) href += `&player=${encodeURIComponent(p.player)}`;
  if (p.sort) href += `&sort=${p.sort.key}&dir=${p.sort.dir}`;
  if (p.limit !== undefined && p.limit !== SHEET_PAGE) href += `&limit=${p.limit}`;
  return p.fixtureId ? `${href}#game-${p.fixtureId}` : href;
}

/** A simulated share as a percentage that never rounds a possibility to 0% or 100% (as the ladder does). */
export const formatChance = chance;

/** A signed miss to one decimal with a true minus sign: "+14.9", "−3.0", "0.0". */
export function formatMiss(diff: number): string {
  const v = Math.round(diff * 10) / 10;
  if (v === 0) return "0.0";
  return `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`;
}

/** "Round 12", or "Opening Round" for round 0. */
export const roundName = (round: number) => (round === 0 ? "Opening Round" : `Round ${round}`);

/** The round as a column mark: "12", or "OR" for the Opening Round. */
export const roundMark = (round: number) => (round === 0 ? "OR" : String(round));
