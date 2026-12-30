import type { ByeClub, ByePlayer, ByeRound, FantasyPlayerRow } from "@/lib/api";

export const BYES_PATH = "/fantasy/byes";
export const BYE_POSITIONS = ["DEF", "MID", "RUC", "FWD"] as const;

/** Players out in a round: all of them, then at each position (a player with two positions counts at both). */
export function byeCounts(players: Pick<ByePlayer, "positions">[]): number[] {
  return [players.length, ...BYE_POSITIONS.map((pos) => players.filter((p) => p.positions.includes(pos)).length)];
}

/** The largest figure in each column of the table, to mark the rounds that hurt most. */
export function heaviest(rounds: ByeRound[]): number[] {
  const counts = rounds.map((r) => byeCounts(r.players));
  return (counts[0] ?? []).map((_, i) => Math.max(...counts.map((c) => c[i])));
}

/** "27–30 May", or "30 May–2 Jun" across months, from calendar dates (UTC, so no time zone can shift the day). */
export function dateSpan(first: string, last: string): string {
  const part = (iso: string, o: Intl.DateTimeFormatOptions) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-AU", { ...o, timeZone: "UTC" });
  const full = (iso: string) => `${part(iso, { day: "numeric" })} ${part(iso, { month: "short" })}`;
  if (first === last) return full(first);
  return first.slice(0, 7) === last.slice(0, 7) ? `${part(first, { day: "numeric" })}–${full(last)}` : `${full(first)}–${full(last)}`;
}

/** "Essendon and Gold Coast", "A, B and C". */
export function listNames(names: string[]): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Each club's byes still to come, by AFL Tables name (a plain object, so pages can hand it to client components). */
export type Byes = Record<string, number[]>;

/** Byes after `round` (-1 = pre-season: all of them); clubs with none left are absent. */
export function byesAfter(clubs: ByeClub[], round: number): Byes {
  return Object.fromEntries(clubs.map((c) => [c.team, c.byes.filter((r) => r > round)] as const).filter(([, b]) => b.length > 0));
}

/** "Bye 14", "Byes 5, 14"; null when the club has none to come. */
export function byeLabel(rounds: number[] | undefined): string | null {
  return rounds?.length ? `${rounds.length === 1 ? "Bye" : "Byes"} ${rounds.join(", ")}` : null;
}

/** How many players "On a bye" names. */
export const ON_BYE_TOP = 20;

/** The best players off, by projected season average, each at his place among `players` (one position's when filtered). */
export function playersOff(players: FantasyPlayerRow[], clubs: string[], top = ON_BYE_TOP): ByePlayer[] {
  return players.filter((p) => p.expected_season_avg !== null)
    .sort((a, b) => b.expected_season_avg! - a.expected_season_avg!)
    .map((p, i) => ({ rank: i + 1, player_id: p.player_id, name: p.name, team: p.team, positions: p.positions, avg: p.expected_season_avg }))
    .filter((p) => clubs.includes(p.team)).slice(0, top);
}
