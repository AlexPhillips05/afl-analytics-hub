import { expect, test } from "vitest";

import { parseCsv } from "@/lib/draft/csv";
import { mockCsv, teamName } from "@/lib/mock/csv";
import { extremes, review } from "@/lib/mock/results";
import type { MockDraft } from "@/lib/mock/types";

import { draftOf } from "./mock-fixtures";

// Six teams, one MID and one DEF each, no interchange: 12 picks. The user has seat 1: picks 1 and 12.
const league = { leagueSize: 6, def: 1, mid: 1, ruc: 0, fwd: 0, flex: 0, bench: 0, basis: "round" as const };
const P = ["MID", "DEF"];
const base = draftOf({ league });
const market = base.market.slice(0, 20).map((p, i) => ({ ...p, positions: [P[i % 2]] }));
const draft: MockDraft = {
  ...base, league, market,
  picks: ["p1", "p3", "p5", "p7", "p9", "p11", "p4", "p6", "p8", "p10", "p12", "p2"],
};
const points = new Map(market.map((p, i) => [p.id, 100 - i]));

test("the table orders teams by their best side", () => {
  const { table } = review(draft, points);
  expect(table[0]).toMatchObject({ team: 0, place: 1 });
  expect(table[0].side.total).toBe(199);              // p1 100 + p2 99
  expect(table.map((t) => t.place)).toEqual([1, 2, 3, 4, 5, 6]);
});

test("the user's starters against the league's, position by position", () => {
  const { positions } = review(draft, points);
  expect(positions.map((p) => p.position)).toEqual(["DEF", "MID"]);
  expect(positions[1]).toEqual({ position: "MID", yours: 100, league: 95 });
  expect(extremes(positions)).toEqual({ best: "DEF", worst: "MID" });
  expect(extremes(positions.slice(0, 1))).toBeNull();
});

test("value and reaches count places from the market rank", () => {
  const { value, reaches } = review(draft, points);
  expect(value.map((v) => [v.player.id, v.pick, v.places])).toEqual([["p2", 12, 10]]);
  expect(reaches).toEqual([]);
  const early = review({ ...draft, picks: ["p15", ...draft.picks.slice(1)] }, points);
  expect(early.reaches.map((r) => [r.player.id, r.places])).toEqual([["p15", -14]]);
});

test("the CSV has a line per pick", () => {
  const lines = parseCsv(mockCsv(draft, new Map([["p1", 100.04]])));
  expect(lines[0]).toEqual(["pick", "round", "team", "player", "club", "positions", "market_rank", "avg"]);
  expect(lines).toHaveLength(13);
  expect(lines[1]).toEqual(["1", "1", "You", "First Player1", "Carlton", "MID", "1", "100.0"]);
  expect(lines[12].slice(0, 4)).toEqual(["12", "2", "You", "First Player2"]);
  expect(teamName(2, draft)).toBe("Team 3");
});
