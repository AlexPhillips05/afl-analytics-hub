import { expect, test } from "vitest";

import type { FantasyPlayerRow } from "@/lib/api";
import { buildPool, leagueFrom } from "@/lib/draft/pool";
import { DEFAULT_DRAFT_SETTINGS, type DraftState } from "@/lib/draft/types";

const row = (id: string, positions: string[], avg: number, over: Partial<FantasyPlayerRow> = {}): FantasyPlayerRow => ({
  player_id: id, name: `Player ${id}`, team: "Carlton", positions, position_fallback: false, games_so_far: 0,
  avg_so_far: null, expected_games_remaining: 20, expected_rest_avg: avg, expected_season_avg: avg,
  expected_season_total: avg * 20, season_avg_p10: avg - 15, season_avg_p90: avg + 15, season_total_p10: 0,
  season_total_p90: 0, chance_next: 0.9, af_proj_avg: null, af_status: null, ppr: 0, vorp: 0, vorp_position: null,
  rank: 0, ...over,
});

const league = leagueFrom({ leagueSize: 1, def: 1, mid: 1, ruc: 1, fwd: 1, flex: 0, bench: 0 });
const state = (over: Partial<DraftState> = {}) => ({
  picks: [], settings: { ...DEFAULT_DRAFT_SETTINGS }, rankings: null, ...over,
});
const players = [row("m1", ["MID"], 100), row("m2", ["MID"], 90), row("m3", ["MID"], 80, { expected_games_remaining: 10 })];

test("model source, per round: ppr = avg x games / remaining; VORP on the whole pool", () => {
  const pool = buildPool({ players, remainingRounds: 20, league, state: state() });
  const byId = new Map(pool.rows.map((r) => [r.player_id, r]));
  expect(byId.get("m3")!.ppr).toBe(40);
  expect(byId.get("m1")!.vorp).toBe(10); // 100 - m2 (90)
  expect(pool.replacement.MID).toBe(90);
});

test("per game basis uses the average and ignores missed games", () => {
  const pool = buildPool({ players, remainingRounds: 20, league, state: state(), basis: "game" });
  expect(pool.rows.find((r) => r.player_id === "m3")!.ppr).toBe(80);
});

test("taken and drafted leave the pool and use slots; VORP recomputes on what's left", () => {
  const pool = buildPool({
    players, remainingRounds: 20, league,
    state: state({ picks: [{ player_id: "m1", kind: "taken" }, { player_id: "ghost", kind: "drafted" }] }),
  });
  expect(pool.status.get("m1")).toBe("taken");
  expect(pool.status.get("m2")).toBe("available");
  // m1 holds the league's one MID slot, so m2 and m3 are both unrostered: replacement = m2 (90), m2's VORP 0.
  expect(pool.replacement.MID).toBe(90);
  expect(pool.rows.find((r) => r.player_id === "m2")!.vorp).toBe(0);
  expect(pool.offBoard).toEqual(["ghost"]);
});

test("your rankings: your avg, your games else the model's, total and season average blended with games so far", () => {
  const mid = [row("a", ["MID"], 100, { games_so_far: 5, avg_so_far: 90, expected_games_remaining: 15 })];
  const pool = buildPool({
    players: mid, remainingRounds: 18, league,
    state: state({
      settings: { ...DEFAULT_DRAFT_SETTINGS, source: "yours" },
      rankings: { fileName: "x.csv", importedAt: "2026-12-19", rows: { a: { avg: 110 } } },
    }),
  });
  const a = pool.rows[0];
  expect(a.expected_rest_avg).toBe(110);
  expect(a.expected_games_remaining).toBe(15);
  expect(a.expected_season_total).toBe(5 * 90 + 110 * 15);
  expect(a.expected_season_avg).toBeCloseTo((450 + 1650) / 20);
  expect(a.season_avg_p10).toBeNull();
  expect(a.ppr).toBeCloseTo((110 * 15) / 18);
});

test("your rankings: missing players filled from the model or left out", () => {
  const rankings = { fileName: "x.csv", importedAt: "2026-12-19", rows: { m2: { avg: 120, games: 20 } } };
  const fill = buildPool({ players, remainingRounds: 20, league, state: state({ settings: { ...DEFAULT_DRAFT_SETTINGS, source: "yours" }, rankings }) });
  expect(fill.rows.map((r) => r.player_id).sort()).toEqual(["m1", "m2", "m3"]);
  const leave = buildPool({ players, remainingRounds: 20, league, state: state({ settings: { ...DEFAULT_DRAFT_SETTINGS, source: "yours", missing: "leave" }, rankings }) });
  expect(leave.rows.map((r) => r.player_id)).toEqual(["m2"]);
});

test("Leave out: a taken player missing from your rankings still uses a league slot", () => {
  const rankings = { fileName: "x.csv", importedAt: "2026-12-19", rows: { m2: { avg: 90, games: 20 }, m3: { avg: 80, games: 20 } } };
  const pool = buildPool({
    players, remainingRounds: 20, league,
    state: state({ settings: { ...DEFAULT_DRAFT_SETTINGS, source: "yours", missing: "leave" }, rankings,
      picks: [{ player_id: "m1", kind: "taken" }] }),
  });
  expect(pool.rows.map((r) => r.player_id).sort()).toEqual(["m2", "m3"]);
  expect(pool.status.get("m1")).toBe("taken");
  // m1 holds the one MID slot, so m2 is unrostered: replacement 90, m2's VORP 0.
  expect(pool.replacement.MID).toBe(90);
});

test("the model source ignores saved rankings", () => {
  const rankings = { fileName: "x.csv", importedAt: "2026-12-19", rows: { m3: { avg: 200 } } };
  const pool = buildPool({ players, remainingRounds: 20, league, state: state({ rankings }) });
  expect(pool.rows.find((r) => r.player_id === "m3")!.expected_rest_avg).toBe(80);
});

test("after the last round, ppr is the season average", () => {
  const pool = buildPool({ players: [row("z", ["MID"], 70)], remainingRounds: 0, league, state: state() });
  expect(pool.rows[0].ppr).toBe(70);
});
