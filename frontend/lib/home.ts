// Home page logic, kept pure so it can be unit tested (async server components can't be, in Vitest).
import type { Accuracy, Game, SeasonInfo, Source } from "@/lib/api";
import { team } from "@/lib/teams";

export type TipsQuery = { season?: number; round?: number };

function wholeNumber(value: string | string[] | undefined): number | undefined {
  const text = Array.isArray(value) ? value[0] : value;
  return text !== undefined && /^\d+$/.test(text) ? Number(text) : undefined;
}

/** ?season=2027&round=1 -> { season: 2027, round: 1 }; anything that isn't a whole number is ignored. */
export function parseTipsQuery(searchParams: Record<string, string | string[] | undefined>): TipsQuery {
  return { season: wholeNumber(searchParams.season), round: wholeNumber(searchParams.round) };
}

/** Live tips by default; a season with no live tips (2022-2026) is shown from the backtest. */
export function sourceFor(seasons: SeasonInfo[], season: number | undefined): Source {
  if (season === undefined) return "live";
  const info = seasons.find((s) => s.season === season);
  return info && !info.sources.includes("live") && info.sources.includes("backtest") ? "backtest" : "live";
}

export type RoundStatus = "Upcoming" | "In progress" | "Complete";

export function roundStatus(games: Game[]): RoundStatus {
  if (games.length > 0 && games.every((g) => g.result !== null)) return "Complete";
  if (games.some((g) => g.locked || g.result !== null)) return "In progress";
  return "Upcoming";
}

/** The first accuracy with any scored games (e.g. this season live, else the latest backtest), or null. */
export function firstWithGames(...candidates: (Accuracy | null)[]): Accuracy | null {
  return candidates.find((a) => a !== null && a.games > 0) ?? null;
}

/**
 * The clubs on a bye: those in the season (`clubs`, AFL Tables names) that don't play this round, sorted by display
 * name. Home-and-away rounds ("Round 12") and the Opening Round have byes; clubs sitting out the finals aren't on
 * one.
 */
export function byes(roundName: string, games: Pick<Game, "home_team" | "away_team">[], clubs: string[]): string[] {
  if (!/^(Round \d+|Opening Round)$/.test(roundName)) return [];
  const playing = new Set(games.flatMap((g) => [g.home_team, g.away_team]));
  return clubs
    .filter((club) => !playing.has(club))
    .sort((a, b) => team(a).name.localeCompare(team(b).name));
}
