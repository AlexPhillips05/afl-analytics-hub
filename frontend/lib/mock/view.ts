// What the draft room shows, worked out from the board and the draft. Pure.
import { ADP_PLATFORMS, type AdpPlatform, adpOf } from "@/lib/adp";
import type { FantasyBoard, FantasyPlayerRow } from "@/lib/api";
import { buildPool, leagueFrom } from "@/lib/draft/pool";
import { bestAvailable, bestTags, type DraftTeam, placeTeam } from "@/lib/draft/team";
import { DEFAULT_DRAFT_SETTINGS } from "@/lib/draft/types";
import { DRAFT_POSITIONS, type DraftPosition } from "@/lib/draft/vorp";
import { teamAt, teamPicks } from "@/lib/mock/order";
import type { MockDraft, MockLeague, MockOrder } from "@/lib/mock/types";

export type MockSort = "market" | "vorp" | "avg" | "last" | "adp" | "list";
export type MockView = {
  /** Players still to be drafted, in market order, with VORP on what's left. */
  available: FantasyPlayerRow[];
  /** "Best DEF" and so on for the user's open slots. */
  tags: Map<string, string[]>;
  team: DraftTeam;
  /** Each board player's points on the league's basis. */
  points: Map<string, number>;
  rank: Map<string, number>;
  /** Each player's positions, the most valuable in this league first: where he plays unless the user moves him. */
  positions: Map<string, string[]>;
};

/**
 * The positions, most valuable first: the lower the best player left once every team has its starters, the more a
 * player there is worth. Starters only: counting FLEX and the interchange, which take anyone, evens the positions
 * out. Worked out on the whole board, so it doesn't change during a draft.
 */
export function positionValue(board: FantasyBoard, league: MockLeague): DraftPosition[] {
  const { replacement } = buildPool({
    players: board.players, remainingRounds: board.remaining_rounds, league: leagueFrom({ ...league, flex: 0, bench: 0 }),
    basis: league.basis, state: { picks: [], settings: DEFAULT_DRAFT_SETTINGS, rankings: null },
  });
  return [...DRAFT_POSITIONS].sort((a, b) => replacement[a] - replacement[b]);
}

/** `value`: positionValue for the draft's league (the same all draft, so the room works it out once). */
export function mockView(board: FantasyBoard, draft: MockDraft, value = positionValue(board, draft.league)): MockView {
  const league = leagueFrom(draft.league), teams = league.leagueSize;
  const rank = new Map(draft.market.map((p, i) => [p.id, i + 1]));
  const pool = buildPool({
    players: board.players, remainingRounds: board.remaining_rounds, league, basis: draft.league.basis,
    state: {
      picks: draft.picks.map((id, i) => ({ player_id: id, kind: teamAt(i, teams) === draft.userTeam ? "drafted" : "taken" })),
      settings: DEFAULT_DRAFT_SETTINGS, rankings: null,
    },
  });
  // Someone added to the board since the draft started isn't part of it.
  const available = pool.rows.filter((r) => pool.status.get(r.player_id) === "available" && rank.has(r.player_id))
    .sort((a, b) => rank.get(a.player_id)! - rank.get(b.player_id)!);
  const at = (p: string) => value.indexOf(p as DraftPosition);
  const positions = new Map(draft.market.map((p) => [p.id, [...p.positions].sort((a, b) => at(a) - at(b))]));
  const team = placeTeam(teamPicks(draft.picks, draft.userTeam, teams)
    .map((id) => ({ playerId: id, positions: positions.get(id)!, pin: draft.pins?.[id] })), league);
  return {
    available, team, rank, positions, tags: bestTags(bestAvailable(available, pool.replacement, team)),
    points: new Map(pool.rows.map((r) => [r.player_id, r.ppr])),
  };
}

/** The platform whose ADP the list shows: the one being drafted by, else the first with figures; none until one has. */
export const shownAdp = (rows: FantasyPlayerRow[], order: MockOrder) => ADP_PLATFORMS.find((p) => p.id === order)
  ?? ADP_PLATFORMS.find((p) => rows.some((r) => adpOf(r, p.id) !== null));

/** `listOrder`: the pre-draft list's player ids; players it leaves out follow in market order. */
export function sortAvailable(rows: FantasyPlayerRow[], sort: MockSort, listOrder: string[] | null,
  adp?: AdpPlatform): FantasyPlayerRow[] {
  if (sort === "vorp") return [...rows].sort((a, b) => b.vorp - a.vorp);
  if (sort === "avg") return [...rows].sort((a, b) => (b.expected_rest_avg ?? 0) - (a.expected_rest_avg ?? 0));
  if (sort === "last") return [...rows].sort((a, b) => (b.last_season_avg ?? 0) - (a.last_season_avg ?? 0));
  if (sort === "adp" && adp !== undefined) {
    const of = (r: FantasyPlayerRow) => adpOf(r, adp) ?? Infinity;
    return [...rows].sort((a, b) => (of(a) === of(b) ? 0 : of(a) - of(b)));
  }
  if (sort === "list" && listOrder !== null) {
    const at = new Map(listOrder.map((id, i) => [id, i]));
    const place = (r: FantasyPlayerRow) => at.get(r.player_id) ?? Infinity;
    return [...rows].sort((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b)));
  }
  return rows;
}

/** "DEF 1/2 · MID 0/3 · ... · INT 0/4": slots filled, for each slot the league has. */
export function needsLine(team: DraftTeam): { label: string; filled: number; size: number }[] {
  return [...DRAFT_POSITIONS, "FLEX" as const, "BENCH" as const].map((group) => {
    const slots = team.slots.filter((s) => s.group === group);
    return { label: group === "BENCH" ? "INT" : group, filled: slots.filter((s) => s.playerId !== null).length, size: slots.length };
  }).filter((n) => n.size > 0);
}
