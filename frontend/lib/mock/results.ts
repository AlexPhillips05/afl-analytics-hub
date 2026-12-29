// The end-of-draft review: every team's best side, the user's side by position, and their picks against the market.
// Pure.
import { leagueFrom } from "@/lib/draft/pool";
import { DRAFT_POSITIONS, type DraftPosition, isDraftPosition } from "@/lib/draft/vorp";
import { type BestSide, bestSide } from "@/lib/mock/lineup";
import { spread } from "@/lib/mock/opinions";
import { teamAt, teamPicks } from "@/lib/mock/order";
import type { MockDraft, MockPlayer } from "@/lib/mock/types";

export type TeamResult = { team: number; place: number; side: BestSide };
export type PositionResult = { position: DraftPosition; yours: number; league: number };
/** `places` > 0: taken that many places after the market had him (value); < 0: that many before (a reach). */
export type PickResult = { player: MockPlayer; pick: number; places: number };
export type Review = { table: TeamResult[]; positions: PositionResult[]; value: PickResult[]; reaches: PickResult[] };

const mean = (xs: number[]) => (xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** `points`: each player's points on the league's basis (a player no longer on the board counts 0). `positions`: his
 * positions, most valuable first; he is shown in the first unless a better side needs him elsewhere. */
export function review(draft: MockDraft, points: Map<string, number>, positions: Map<string, string[]> = new Map()): Review {
  const league = leagueFrom(draft.league), teams = league.leagueSize;
  const players = new Map(draft.market.map((p) => [p.id, p]));
  const pointsOf = (id: string) => points.get(id) ?? 0;
  const sides = Array.from({ length: teams }, (_, team) => bestSide(teamPicks(draft.picks, team, teams)
    .map((id) => ({ id, positions: players.get(id)!.positions, points: pointsOf(id),
      prefer: (team === draft.userTeam ? draft.pins?.[id] : undefined)
        ?? positions.get(id)?.find(isDraftPosition) })), league));
  const table = sides.map((side, team) => ({ team, side })).sort((a, b) => b.side.total - a.side.total)
    .map((t, i) => ({ ...t, place: i + 1 }));

  const starting = (side: BestSide, position: DraftPosition) =>
    mean(side.starters.filter((s) => s.group === position).map((s) => (s.id === null ? 0 : pointsOf(s.id))));
  const byPosition = DRAFT_POSITIONS.filter((p) => league.starters[p] > 0).map((position) => ({
    position, yours: starting(sides[draft.userTeam], position), league: mean(sides.map((s) => starting(s, position))),
  }));

  // Ordered by places for where he sits in the market: 10 places is a lot at the top and little at the end.
  const weight = (p: PickResult) => p.places / spread(p.pick - p.places);
  const rank = new Map(draft.market.map((p, i) => [p.id, i + 1]));
  const yours = draft.picks.flatMap((id, i): PickResult[] => (teamAt(i, teams) === draft.userTeam
    ? [{ player: players.get(id)!, pick: i + 1, places: i + 1 - rank.get(id)! }] : []))
    .sort((a, b) => weight(b) - weight(a));
  return {
    table, positions: byPosition, value: yours.filter((p) => p.places > 0).slice(0, 3),
    reaches: yours.filter((p) => p.places < 0).reverse().slice(0, 3),
  };
}

/** The strongest and weakest position against the league average, or null when the league starts only one. */
export function extremes(positions: PositionResult[]): { best: DraftPosition; worst: DraftPosition } | null {
  if (positions.length < 2) return null;
  const order = [...positions].sort((a, b) => (b.yours - b.league) - (a.yours - a.league));
  return { best: order[0].position, worst: order[order.length - 1].position };
}
