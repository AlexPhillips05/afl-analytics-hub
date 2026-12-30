import { expect, test } from "vitest";

import type { FantasyPlayerRow } from "@/lib/api";
import { parseCsv } from "@/lib/draft/csv";
import { boardLines, exportCsv, exportFileName } from "@/lib/draft/csv-export";

const row = (id: string, over: Partial<FantasyPlayerRow> = {}): FantasyPlayerRow => ({
  player_id: id, name: `Player ${id}`, team: "Footscray", positions: ["DEF", "MID"], position_fallback: false,
  games_so_far: 0, avg_so_far: null, expected_games_remaining: 19.44, expected_rest_avg: 101.26,
  expected_season_avg: 101.26, expected_season_total: 1968.49, season_avg_p10: 90, season_avg_p90: 110,
  season_total_p10: 0, season_total_p90: 0, chance_next: 0.9, af_proj_avg: null, af_status: null, ppr: 80,
  vorp: -3.24, vorp_position: "DEF", rank: 1, ...over,
});

test("columns, fan team names, positions with a slash, one decimal, tiers from groups", () => {
  const groups = [{ label: "Tier 1", rows: [row("a", { last_season_avg: 97.66, p_avg_100: 0.643 })], start: 0 }, { label: "Tier 2", rows: [row("b", { expected_season_avg: null })], start: 1 }];
  const csv = exportCsv(boardLines(groups, new Map([["a", 1], ["b", 2]])));
  expect(parseCsv(csv)).toEqual([
    ["rank", "player", "team", "positions", "avg", "last_avg", "chance_100", "games", "total", "vorp", "tier"],
    ["1", "Player a", "Western Bulldogs", "DEF/MID", "101.3", "97.7", "64", "19.4", "1968.5", "-3.2", "1"],
    ["2", "Player b", "Western Bulldogs", "DEF/MID", "", "", "", "19.4", "1968.5", "-3.2", "2"],
  ]);
});

test("a status column only when there are draft marks; unranked rows have no rank; untiered groups no tier", () => {
  const groups = [{ label: "", rows: [row("a")], start: 0 }];
  const lines = boardLines(groups, new Map()).map((l) => ({ ...l, status: "taken" as const }));
  expect(parseCsv(exportCsv(lines))[1]).toEqual(["", "Player a", "Western Bulldogs", "DEF/MID", "101.3", "", "", "19.4", "1968.5", "-3.2", "", "taken"]);
  expect(parseCsv(exportCsv(lines))[0].at(-1)).toBe("status");
});

test("file names", () => {
  expect(exportFileName({ season: 2027, round: -1, yours: false })).toBe("behind-the-posts-fantasy-2027-preseason.csv");
  expect(exportFileName({ season: 2026, round: 5, yours: true })).toBe("behind-the-posts-fantasy-2026-after-r5-yours.csv");
});
