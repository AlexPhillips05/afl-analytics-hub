import { expect, test } from "vitest";

import { mockView, needsLine, positionValue, sortAvailable } from "@/lib/mock/view";

import { board, draftOf, row } from "./mock-fixtures";

test("drafted players leave the list and the user's go into their slots", () => {
  const view = mockView(board(), { ...draftOf(), picks: ["p2", "p1"] });    // the user (seat 1) took p2, a DEF
  expect(view.available.map((r) => r.player_id).slice(0, 2)).toEqual(["p3", "p4"]);
  expect(needsLine(view.team).map((n) => `${n.label} ${n.filled}/${n.size}`))
    .toEqual(["DEF 1/2", "MID 0/3", "RUC 0/1", "FWD 0/2", "INT 0/4"]);
  expect([...view.tags.values()].flat()).toContain("Best RUC");
});

test("a player added to the board since the draft started isn't in it; one gone from it scores nothing", () => {
  const now = board();
  now.players = [...now.players.slice(1), row(999, ["MID"], { expected_rest_avg: 150 })];
  const view = mockView(now, draftOf());
  expect(view.available.some((r) => r.player_id === "p999")).toBe(false);
  expect(view.points.has("p1")).toBe(false);
});

test("sorts: market by default, VORP, average, and My list with the rest after it", () => {
  const rows = [row(1, ["MID"], { vorp: 1, expected_rest_avg: 80 }), row(2, ["MID"], { vorp: 9, expected_rest_avg: 70 }),
    row(3, ["MID"], { vorp: 5, expected_rest_avg: 90 })];
  const ids = (sort: Parameters<typeof sortAvailable>[1], list: string[] | null = null) =>
    sortAvailable(rows, sort, list).map((r) => r.player_id);
  expect(ids("market")).toEqual(["p1", "p2", "p3"]);
  expect(ids("vorp")).toEqual(["p2", "p3", "p1"]);
  expect(ids("avg")).toEqual(["p3", "p1", "p2"]);
  expect(ids("list", ["p3", "gone"])).toEqual(["p3", "p1", "p2"]);
});

test("a player with two positions plays the scarcer one first", () => {
  // Plenty of good MIDs, few FWDs: with every starter gone the best FWD left is far worse.
  const now = board(0);
  now.players = Array.from({ length: 120 }, (_, i) => row(i + 1, i === 0 ? ["MID", "FWD"] : [["MID"], ["MID"], ["DEF"], ["MID"], ["RUC"], ["FWD"]][i % 6]));
  const d = draftOf(), league = { ...d.league, leagueSize: 6, flex: 1 };
  expect(positionValue(now, league).indexOf("FWD")).toBeLessThan(positionValue(now, league).indexOf("MID"));
  const market = now.players.map((p) => ({ id: p.player_id, name: p.name, team: p.team, positions: p.positions }));
  const view = mockView(now, { ...d, league, market, picks: ["p1"] });
  expect(view.positions.get("p1")).toEqual(["FWD", "MID"]);
  expect(view.team.slots.find((s) => s.playerId === "p1")?.group).toBe("FWD");
});

test("ADP sorts lowest first, players without one last", () => {
  const rows = [row(1, ["MID"]), row(2, ["MID"], { adp: { keeper: 9 } }), row(3, ["MID"], { adp: { keeper: 2 } })];
  expect(sortAvailable(rows, "adp", null, "keeper").map((r) => r.player_id)).toEqual(["p3", "p2", "p1"]);
});
