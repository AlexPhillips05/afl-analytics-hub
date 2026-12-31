// Draft mode's board pool: the rankings source (model or yours), points per round on the chosen basis, taken and
// drafted players removed (they use league slots first, in pick order), VORP on what's left. Pure.
import type { FantasyPlayerRow } from "@/lib/api";
import type { DraftState, YourRanking } from "@/lib/draft/types";
import {
  DRAFT_POSITIONS, type DraftPosition, isDraftPosition, type League, pointsPerRound, type VorpPlayer, vorp,
} from "@/lib/draft/vorp";

export type PickStatus = "available" | "taken" | "drafted";
export type DraftPool = {
  rows: FantasyPlayerRow[];
  status: Map<string, PickStatus>;
  replacement: Record<DraftPosition, number>;
  /** Picks whose player isn't on this board (e.g. delisted since). */
  offBoard: string[];
};

export function leagueFrom(p: { leagueSize: number; def: number; mid: number; ruc: number; fwd: number; flex: number; bench: number }): League {
  return { leagueSize: p.leagueSize, starters: { DEF: p.def, MID: p.mid, RUC: p.ruc, FWD: p.fwd, FLEX: p.flex }, bench: p.bench };
}

/** A row under your rankings: your average for the rest of the season, your games else the model's. */
function yours(row: FantasyPlayerRow, r: YourRanking): FantasyPlayerRow {
  const games = r.games ?? row.expected_games_remaining;
  const total = row.games_so_far * (row.avg_so_far ?? 0) + r.avg * games;
  const played = row.games_so_far + games;
  return {
    ...row, expected_rest_avg: r.avg, expected_games_remaining: games, expected_season_total: total,
    expected_season_avg: played > 0 ? total / played : r.avg,
    // The model's ranges and chance of 100+ don't describe your numbers.
    season_avg_p10: null, season_avg_p90: null, p_avg_100: null, season_total_p10: total, season_total_p90: total,
  };
}

function ppr(row: FantasyPlayerRow, remaining: number, basis: "round" | "game"): number {
  if (basis === "round") {
    return pointsPerRound(row.expected_rest_avg, row.expected_games_remaining, remaining, row.expected_season_avg);
  }
  return remaining > 0 ? row.expected_rest_avg ?? 0 : row.expected_season_avg ?? 0;
}

export function buildPool({ players, remainingRounds, league, state, basis = "round" }: {
  players: FantasyPlayerRow[]; remainingRounds: number; league: League;
  state: Pick<DraftState, "picks" | "settings" | "rankings">;
  /** VORP basis (a page setting, `basis` in the URL); per round when not given. */
  basis?: "round" | "game";
}): DraftPool {
  const { settings, rankings, picks } = state;
  const useYours = settings.source === "yours" && rankings !== null;
  // Every board player, whether or not his row is shown: a left-out taken player still uses a league slot.
  const board = players.map((row) => {
    const r = useYours ? rankings.rows[row.player_id] : undefined;
    const base = r ? yours(row, r) : row;
    return { ...base, ppr: ppr(base, remainingRounds, basis) };
  });
  const leftOut = new Set(
    useYours && settings.missing === "leave"
      ? board.filter((r) => !rankings.rows[r.player_id]).map((r) => r.player_id)
      : [],
  );
  const shown = board.filter((r) => !leftOut.has(r.player_id));

  const byId = new Map(board.map((r) => [r.player_id, r]));
  const status = new Map<string, PickStatus>(board.map((r) => [r.player_id, "available"]));
  const offBoard: string[] = [];
  const prerostered: VorpPlayer[] = [];
  for (const pick of picks) {
    const row = byId.get(pick.player_id);
    if (!row) {
      if (pick.kind === "drafted" && !players.some((p) => p.player_id === pick.player_id)) offBoard.push(pick.player_id);
      continue;
    }
    status.set(row.player_id, pick.kind);
    prerostered.push({ id: row.player_id, ppr: row.ppr, positions: row.positions });
  }

  const available = shown.filter((r) => status.get(r.player_id) === "available");
  const { values, replacement } = vorp(
    available.map((r) => ({ id: r.player_id, ppr: r.ppr, positions: r.positions })), league, prerostered);

  const rows = shown.map((row) => {
    const v = values.get(row.player_id);
    if (v) return { ...row, vorp: v.vorp, vorp_position: v.position };
    // Taken or drafted: measured against the same replacement level, for display only.
    const positions = row.positions.filter(isDraftPosition);
    if (positions.length === 0) return { ...row, vorp: 0, vorp_position: null };
    const best = positions.reduce((b, q) => (row.ppr - replacement[q] > row.ppr - replacement[b] ? q : b));
    return { ...row, vorp: row.ppr - replacement[best], vorp_position: best };
  });
  return { rows, status, replacement, offBoard };
}

export { DRAFT_POSITIONS };
