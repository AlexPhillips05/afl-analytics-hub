import type { FantasyBoard, FantasyPlayerRow } from "@/lib/api";
import { newDraft } from "@/lib/mock/start";
import { DEFAULT_SETUP, type MockDraft, type MockSetup } from "@/lib/mock/types";

export const row = (n: number, positions: string[], over: Partial<FantasyPlayerRow> = {}): FantasyPlayerRow => ({
  player_id: `p${n}`, name: `First Player${n}`, team: "Carlton", positions, position_fallback: false, games_so_far: 0,
  avg_so_far: null, expected_games_remaining: 20, expected_rest_avg: 120 - n / 2, expected_season_avg: 120 - n / 2,
  expected_season_total: 2000, season_avg_p10: null, season_avg_p90: null, season_total_p10: 0, season_total_p90: 0,
  chance_next: null, af_proj_avg: null, af_status: null, ppr: 0, vorp: 0, vorp_position: null, rank: n, market_rank: n,
  ...over,
});
const CYCLE = [["MID"], ["DEF"], ["FWD"], ["MID"], ["DEF", "MID"], ["RUC"], ["FWD"], ["MID", "FWD"], ["DEF"]];
/** `count` players, market rank = number, positions in a repeating mix. */
export const board = (count = 160): FantasyBoard => ({
  season: 2027, round: -1, source: "live", remaining_rounds: 24,
  settings: { league_size: 10, def: 2, mid: 3, ruc: 1, fwd: 2, bench: 4, sort: "avg" },
  players: Array.from({ length: count }, (_, i) => row(i + 1, CYCLE[i % CYCLE.length])),
});
export const setup = (over: Partial<MockSetup> = {}): MockSetup => ({
  ...DEFAULT_SETUP, position: 1, league: { ...DEFAULT_SETUP.league, leagueSize: 6 }, ...over,
});
export const draftOf = (over: Partial<MockSetup> = {}, seed = 7): MockDraft =>
  newDraft({ season: 2027, rows: board().players, setup: setup(over), seed, now: new Date("2027-01-05T00:00:00Z") });

/** localStorage stand-in. */
export function memory(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k),
    clear: () => data.clear(), key: () => null, get length() { return data.size; },
  };
}
