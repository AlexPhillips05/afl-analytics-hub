import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";

import { type League, pointsPerRound, vorp } from "@/lib/draft/vorp";

type Case = {
  name: string; league_size: number; starters: League["starters"]; bench: number;
  players: [string, number, string[]][]; expected: Record<string, [number, string | null]>;
};

// One file for both suites (backend/tests/fixtures/make_vorp_cases.py writes it from the Python vorp()).
// Resolved from the cwd (npm test runs in frontend/): import.meta.url is not a file: URL under this Vitest/jsdom setup.
const CASES: Case[] = JSON.parse(readFileSync(
  resolve(process.cwd(), "../backend/tests/fixtures/vorp_cases.json"), "utf8"));

describe("vorp matches the Python implementation", () => {
  test.each(CASES.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const { values } = vorp(
      c.players.map(([id, ppr, positions]) => ({ id, ppr, positions })),
      { leagueSize: c.league_size, starters: c.starters, bench: c.bench },
    );
    expect(new Set(values.keys())).toEqual(new Set(Object.keys(c.expected)));
    for (const [id, [value, position]] of Object.entries(c.expected)) {
      expect(values.get(id)!.vorp).toBeCloseTo(value, 9);
      expect(values.get(id)!.position).toBe(position);
    }
  });
});

const ONE: League = { leagueSize: 1, starters: { DEF: 1, MID: 1, RUC: 1, FWD: 1 }, bench: 0 };

describe("pre-rostered players (taken and drafted)", () => {
  test("they use slots before the pool fills, raising replacement level", () => {
    const pool = [{ id: "m2", ppr: 90, positions: ["MID"] }, { id: "m3", ppr: 80, positions: ["MID"] }];
    // No one taken: m2 fills the single MID slot, replacement is m3 (80).
    expect(vorp(pool, ONE).replacement.MID).toBe(80);
    // m1 already taken: it holds the MID slot, so m2 is unrostered and replacement is 90.
    const r = vorp(pool, ONE, [{ id: "m1", ppr: 100, positions: ["MID"] }]);
    expect(r.replacement.MID).toBe(90);
    expect(r.values.get("m2")!.vorp).toBe(0);
    expect(r.values.has("m1")).toBe(false);
  });

  test("a pre-rostered dual-position player takes the position with more open slots", () => {
    const league: League = { leagueSize: 1, starters: { DEF: 1, MID: 2, RUC: 1, FWD: 1 }, bench: 0 };
    const pool = [{ id: "d1", ppr: 70, positions: ["DEF"] }, { id: "d2", ppr: 60, positions: ["DEF"] }];
    const r = vorp(pool, league, [{ id: "x", ppr: 99, positions: ["DEF", "MID"] }]);
    // x goes to MID (2 open) not DEF (1 open), so d1 still gets DEF; replacement DEF = d2.
    expect(r.replacement.DEF).toBe(60);
  });

  test("a pre-rostered player with a full position takes FLEX, else bench; a positionless one never does", () => {
    const league: League = { leagueSize: 1, starters: { DEF: 1, MID: 1, RUC: 1, FWD: 1, FLEX: 1 }, bench: 0 };
    const pool = [{ id: "m2", ppr: 90, positions: ["MID"] }, { id: "m3", ppr: 80, positions: ["MID"] }];
    // m1 holds MID, m0 holds FLEX: m2 and m3 are both unrostered, replacement is m2 (90).
    const both = vorp(pool, league, [{ id: "m1", ppr: 100, positions: ["MID"] }, { id: "m0", ppr: 99, positions: ["MID"] }]);
    expect(both.replacement.MID).toBe(90);
    // A positionless pre-rostered player cannot take FLEX: m2 still does.
    const none = vorp(pool, league, [{ id: "m1", ppr: 100, positions: ["MID"] }, { id: "x", ppr: 1, positions: [] }]);
    expect(none.replacement.MID).toBe(80);
  });

  test("pre-rostered beyond every slot uses nothing", () => {
    const r = vorp([{ id: "m2", ppr: 50, positions: ["MID"] }], ONE,
      [{ id: "a", ppr: 1, positions: ["MID"] }, { id: "b", ppr: 1, positions: ["MID"] }]);
    expect(r.replacement.MID).toBe(50);
  });
});

test("pointsPerRound matches the API's points_per_round", () => {
  expect(pointsPerRound(100, 10, 20, 95)).toBe(50);
  expect(pointsPerRound(null, 0, 20, 95)).toBe(0);
  expect(pointsPerRound(100, 0, 0, 95)).toBe(95);
  expect(pointsPerRound(100, 0, 0, null)).toBe(0);
});
