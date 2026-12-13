// Team ratings for display: units (points vs average or Elo), ranking, selection and tooltip words. Pure.

import type { RatingGame, RatingHistory, RatingTeam } from "@/lib/api";
import { team, venueName } from "@/lib/teams";

export type RatingScale = "points" | "elo";

/** An average club's Elo rating: 0 points. */
export const AVERAGE_ELO = 1500;

const usesPoints = (scale: RatingScale, ppe: number | null): ppe is number => scale === "points" && ppe !== null;

/** A rating in the chosen units: points better (+) or worse (−) than an average club at a neutral ground, or Elo. */
export function toDisplay(elo: number, scale: RatingScale, pointsPerElo: number | null): number {
  return usesPoints(scale, pointsPerElo) ? (elo - AVERAGE_ELO) * pointsPerElo : elo;
}

/** 1617.3 -> "+15.0" (points, at 0.128 per Elo point) or "1617" (Elo). Elo when no scale is stored. */
export function formatRating(elo: number, scale: RatingScale, pointsPerElo: number | null): string {
  if (!usesPoints(scale, pointsPerElo)) return Math.round(elo).toString();
  const points = Math.round(toDisplay(elo, scale, pointsPerElo) * 10) / 10;
  return `${points < 0 ? "−" : "+"}${Math.abs(points).toFixed(1)}`;
}

/** An Elo change: "▲ +4.1" / "▼ −2.0" in points, "▲ +32" / "▼ −16" in Elo (true minus); "–" when it rounds to nothing. */
export function formatChange(deltaElo: number, scale: RatingScale, pointsPerElo: number | null): string {
  const points = usesPoints(scale, pointsPerElo);
  const value = points ? Math.round(deltaElo * pointsPerElo * 10) / 10 : Math.round(deltaElo);
  if (value === 0) return "–";
  return `${value > 0 ? "▲ +" : "▼ −"}${points ? Math.abs(value).toFixed(1) : Math.abs(value)}`;
}

/** Whether a formatted change (formatChange) went up, down or nowhere, for its colour. */
export function changeTone(text: string): "up" | "down" | "flat" {
  return text.startsWith("▲") ? "up" : text.startsWith("▼") ? "down" : "flat";
}

/** Clubs by latest rating, highest first (ties by name). */
export function ranked(teams: RatingTeam[]): RatingTeam[] {
  return [...teams].sort((a, b) => b.rating - a.rating || a.team.localeCompare(b.team));
}

/** Elo change over a club's last `games` games (byes and the season start don't count). */
export function recentChange(club: RatingTeam, games = 3): number {
  return club.points
    .filter((p) => p.game !== null)
    .slice(-games)
    .reduce((sum, p) => sum + p.change, 0);
}

/** The clubs picked when the page opens: every club, highest rated first (the draw-in staggers down the ladder). */
export function defaultSelection(teams: RatingTeam[]): string[] {
  return ranked(teams).map((t) => t.team);
}

/** Elo change from the start of the season to the club's latest rating. */
export function seasonChange(club: RatingTeam): number {
  return club.points.length === 0 ? 0 : club.rating - club.points[0].rating;
}

export type SortKey = "rating" | "last3" | "season";
export type Sort = { key: SortKey; dir: "desc" | "asc" };

const SORT_VALUE: Record<SortKey, (club: RatingTeam) => number> = {
  rating: (club) => club.rating,
  last3: recentChange,
  season: seasonChange,
};

/** Clubs ordered by a column, largest ("desc") or smallest ("asc") first; ties by name. */
export function sortClubs(teams: RatingTeam[], sort: Sort): RatingTeam[] {
  const value = SORT_VALUE[sort.key];
  const sign = sort.dir === "desc" ? -1 : 1;
  return [...teams].sort((a, b) => sign * (value(a) - value(b)) || a.team.localeCompare(b.team));
}

/** Pressing a heading: the sorted one flips direction; another starts largest first. */
export function nextSort(current: Sort, key: SortKey): Sort {
  if (current.key !== key) return { key, dir: "desc" };
  return { key, dir: current.dir === "desc" ? "asc" : "desc" };
}

/**
 * Line colour per picked club: always its primary. No clash colours on the ratings chart: with up to 18 lines some
 * clashes are unavoidable, and the primaries are the colours fans know (the tooltip and list name each club).
 */
export function lineColours(selected: string[]): Record<string, string> {
  return Object.fromEntries(selected.map((name) => [name, team(name).colour]));
}

const SLOT_NAMES: Record<string, string> = {
  start: "Start of season",
  R0: "Opening Round",
  WF: "Wildcard Round",
  F1: "Finals week 1",
  SF: "Semi-finals",
  PF: "Preliminary finals",
  GF: "Grand Final",
};

/** A round slot's full name: "R7" -> "Round 7". */
export function slotName(key: string): string {
  return SLOT_NAMES[key] ?? `Round ${key.slice(1)}`;
}

/** The game behind a point: "Win vs Geelong Cats 92–80 at MCG", "Loss vs …", "Draw vs …". */
export function gameText(game: RatingGame): string {
  const verb =
    game.score_for > game.score_against ? "Win vs" : game.score_for < game.score_against ? "Loss vs" : "Draw vs";
  return `${verb} ${team(game.opponent).name} ${game.score_for}–${game.score_against} at ${venueName(game.venue)}`;
}

/** The season's state for the title chip, worded like the ladder's: "Final" once the Grand Final is in, "After
 * {slot}" during the season (the latest slot with a game), "Pre-season" before any game. */
export function ratingsStatus(history: Pick<RatingHistory, "slots" | "teams">): string {
  const played = new Set(history.teams.flatMap((t) => t.points.filter((p) => p.game !== null).map((p) => p.slot)));
  if (played.size === 0) return "Pre-season";
  if (played.has("GF")) return "Final";
  const latest = [...history.slots].reverse().find((s) => played.has(s.key));
  return latest ? `After ${latest.label}` : "In progress";
}
