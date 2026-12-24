import { describe, expect, test } from "vitest";

import type { RoleCell, RolePlayer } from "@/lib/api";
import {
  bandLabels, cellStep, cellValue, formatAvg, formatShare, limitPlayers, parseRolesParams, rolesHref, ROLES_PAGE, sortPlayers,
} from "@/lib/roles";

const played = (round: number, count: number, share: number | null, play_on: number | null = null): RoleCell =>
  ({ round, status: "played", count, share, play_on, hitouts: null });
const player = (name: string, avg_share: number | null, avg_count: number, games: number, cells: RoleCell[],
                play_on_pct: number | null = null, hitout_pct: number | null = null): RolePlayer =>
  ({ player_id: name, name, team: "Sydney", games, avg_share, avg_count, play_on_pct, hitout_pct, total: 0,
     total_play_on: null, total_hitouts: null, cells });

describe("params", () => {
  test("defaults (Fantasy points, Count) and unknown values fall back", () => {
    expect(parseRolesParams({})).toEqual({ stat: "fantasy", show: "count", dir: "desc", limit: 200 });
    expect(parseRolesParams({ stat: "hitouts", show: "x", dir: "up", sort: "r-x" }))
      .toEqual({ stat: "fantasy", show: "count", dir: "desc", limit: 200 });
    expect(parseRolesParams({ stat: "cba" })).toEqual({ stat: "cba", show: "share", dir: "desc", limit: 200 });
    expect(parseRolesParams({ season: "2026", stat: "ruck", team: "Footscray", show: "count", q: " daicos ",
                              sort: "r12", dir: "asc" }))
      .toEqual({ season: 2026, stat: "ruck", team: "Footscray", show: "count", q: "daicos", sort: "r12", dir: "asc", limit: 200 });
  });

  test("href is /fantasy/data and leaves defaults out; changing stat drops show and sort", () => {
    const p = parseRolesParams({ season: "2026", stat: "cba", show: "count", sort: "avg", dir: "asc" });
    expect(rolesHref(p, {})).toBe("/fantasy/data?season=2026&stat=cba&show=count&sort=avg&dir=asc");
    expect(rolesHref(p, { stat: "kickins" })).toBe("/fantasy/data?season=2026&stat=kickins");
    expect(rolesHref(p, { stat: "fantasy" })).toBe("/fantasy/data?season=2026");
    expect(rolesHref(parseRolesParams({}), {})).toBe("/fantasy/data");
    expect(rolesHref(parseRolesParams({}), { show: "share" })).toBe("/fantasy/data?show=share");
    expect(rolesHref(parseRolesParams({}), { team: "Footscray" })).toBe("/fantasy/data?team=Footscray");
  });

  test("kick-ins and fantasy points default to Count; the switch is in the URL only when it isn't the stat's default", () => {
    const ki = parseRolesParams({ stat: "kickins" });
    expect(ki.show).toBe("count");
    expect(parseRolesParams({ stat: "kickins", show: "share" }).show).toBe("share");
    expect(rolesHref(ki, {})).toBe("/fantasy/data?stat=kickins");
    expect(rolesHref(ki, { show: "share" })).toBe("/fantasy/data?stat=kickins&show=share");
    expect(rolesHref(parseRolesParams({ stat: "cba", show: "count" }), { stat: "kickins" })).toBe("/fantasy/data?stat=kickins");
    expect(rolesHref(parseRolesParams({ stat: "kickins", show: "share" }), { stat: "ruck" })).toBe("/fantasy/data?stat=ruck");
  });
});

describe("sorting", () => {
  const a = player("Alpha", 0.5, 10, 3, [played(1, 10, 0.5), { round: 2, status: "bye", count: null, share: null, play_on: null, hitouts: null }]);
  const b = player("Bravo", 0.8, 8, 2, [played(1, 8, 0.9), played(2, 6, 0.7)]);
  const c = player("Charlie", null, 0, 1, [played(1, 0, null), played(2, 12, 0.95)]);

  test("no sort orders by the Avg column as shown: share, or count under the switch", () => {
    expect(sortPlayers([a, b, c], parseRolesParams({ stat: "cba" })).map((p) => p.name)).toEqual(["Bravo", "Alpha", "Charlie"]);
    expect(sortPlayers([a, b, c], parseRolesParams({ stat: "cba", show: "count" })).map((p) => p.name)).toEqual(["Alpha", "Bravo", "Charlie"]);
  });

  test("avg sorts by share or count per the switch, nulls last either way", () => {
    expect(sortPlayers([a, b, c], parseRolesParams({ stat: "cba", sort: "avg" })).map((p) => p.name)).toEqual(["Bravo", "Alpha", "Charlie"]);
    expect(sortPlayers([a, b, c], parseRolesParams({ stat: "cba", sort: "avg", dir: "asc" })).map((p) => p.name)).toEqual(["Alpha", "Bravo", "Charlie"]);
    expect(sortPlayers([a, b, c], parseRolesParams({ stat: "cba", sort: "avg", show: "count" })).map((p) => p.name)).toEqual(["Alpha", "Bravo", "Charlie"]);
  });

  test("a round sorts by that round's cell; byes and DNP last", () => {
    expect(sortPlayers([a, b, c], parseRolesParams({ stat: "cba", sort: "r2" })).map((p) => p.name)).toEqual(["Charlie", "Bravo", "Alpha"]);
    expect(sortPlayers([a, b, c], parseRolesParams({ stat: "cba", sort: "player", dir: "asc" })).map((p) => p.name)).toEqual(["Alpha", "Bravo", "Charlie"]);
    expect(sortPlayers([a, b, c], parseRolesParams({ stat: "cba", sort: "games" })).map((p) => p.name)).toEqual(["Alpha", "Bravo", "Charlie"]);
  });

  test("kick-in cells sort by count (the default) or share, PO% by play-on rate", () => {
    const k1 = player("K1", 0.8, 4, 2, [played(1, 5, 0.83, 4)], 0.9);
    const k2 = player("K2", 0.5, 5, 2, [played(1, 6, 0.6, 2)], 0.4);
    expect(cellValue(k1.cells[0], "kickins", "count")).toBe(5);
    expect(cellValue(k1.cells[0], "kickins", "share")).toBe(0.83);
    expect(sortPlayers([k1, k2], parseRolesParams({ stat: "kickins", sort: "r1" })).map((p) => p.name)).toEqual(["K2", "K1"]);
    expect(sortPlayers([k2, k1], parseRolesParams({ stat: "kickins", show: "share", sort: "r1" })).map((p) => p.name)).toEqual(["K1", "K2"]);
    expect(sortPlayers([k1, k2], parseRolesParams({ stat: "kickins", show: "share", sort: "avg" })).map((p) => p.name)).toEqual(["K1", "K2"]);
    expect(sortPlayers([k2, k1], parseRolesParams({ stat: "kickins", sort: "po" })).map((p) => p.name)).toEqual(["K1", "K2"]);
    const r1 = player("R1", 0.7, 30, 2, [played(1, 30, 0.7)], null, 0.45);
    const r2 = player("R2", 0.6, 25, 2, [played(1, 25, 0.6)], null, 0.55);
    expect(sortPlayers([r1, r2], parseRolesParams({ stat: "ruck", sort: "ho" })).map((p) => p.name)).toEqual(["R2", "R1"]);
  });
});

describe("shading and format", () => {
  const played = (count: number | null, share: number | null) => ({ count, share });
  test("CBAs step at 25 / 50 / 75%", () => {
    expect([null, 0, 0.1, 0.25, 0.5, 0.74, 0.75, 1].map((s) => cellStep(played(1, s), "cba", "share"))).toEqual([0, 0, 1, 2, 3, 3, 4, 4]);
    expect(bandLabels("cba", "share")).toEqual(["Under 25%", "25–50%", "50–75%", "75%+"]);
  });
  test("ruck contests step at 15 / 40 / 65% (a lead ruck has about 73%); Count keeps the share colours", () => {
    expect([0.14, 0.15, 0.39, 0.4, 0.64, 0.65].map((s) => cellStep(played(1, s), "ruck", "count"))).toEqual([1, 2, 2, 3, 3, 4]);
    expect(bandLabels("ruck", "share")).toEqual(["Under 15%", "15–40%", "40–65%", "65%+"]);
  });
  test("kick-ins step at 20 / 35 / 50% (a main kicker has about 50%)", () => {
    expect([null, 0, 0.19, 0.2, 0.34, 0.35, 0.49, 0.5, 0.9].map((s) => cellStep(played(1, s), "kickins", "count"))).toEqual([0, 0, 1, 2, 2, 3, 3, 4, 4]);
    expect(bandLabels("kickins", "count")).toEqual(["Under 20%", "20–35%", "35–50%", "50%+"]);
  });
  test("fantasy points: Count is coloured by the score (60 / 80 / 100), Share by share of the club's points (4 / 5 / 6%)", () => {
    expect([null, 0, 59, 60, 79, 80, 99, 100, 150].map((c) => cellStep(played(c, 0.05), "fantasy", "count"))).toEqual([0, 0, 1, 2, 2, 3, 3, 4, 4]);
    expect([0.039, 0.04, 0.05, 0.06, 0.12].map((s) => cellStep(played(80, s), "fantasy", "share"))).toEqual([1, 2, 3, 4, 4]);
    expect(bandLabels("fantasy", "count")).toEqual(["Under 60", "60–80", "80–100", "100+"]);
    expect(bandLabels("fantasy", "share")).toEqual(["Under 4%", "4–5%", "5–6%", "6%+"]);
  });
  test("formats; fantasy shares to one decimal", () => {
    expect(formatShare(0.784)).toBe("78%");
    expect(formatShare(0.0543, 1)).toBe("5.4%");
    expect(formatShare(null)).toBe("—");
    expect(formatAvg(16.04)).toBe("16.0");
    expect(formatAvg(null)).toBe("—");
  });
});

describe("the All clubs limit", () => {
  const many = Array.from({ length: 450 }, (_, i) => ({ player_id: `p${i}`, name: `P${i}` }) as RolePlayer);

  test("limit parses in steps of 200, lives in the URL, and resets when anything else changes", () => {
    expect(ROLES_PAGE).toBe(200);
    expect(parseRolesParams({ limit: "400" }).limit).toBe(400);
    for (const bad of ["150", "0", "x", "-200"]) expect(parseRolesParams({ limit: bad }).limit).toBe(200);
    const p = parseRolesParams({ limit: "400" });
    expect(rolesHref(p, {})).toBe("/fantasy/data?limit=400");
    expect(rolesHref(p, { limit: 600 })).toBe("/fantasy/data?limit=600");
    expect(rolesHref(p, { sort: "games" })).toBe("/fantasy/data?sort=games");
    expect(rolesHref(p, { show: "share" })).toBe("/fantasy/data?show=share");
  });

  test("All clubs draws the first `limit` rows; a club or a search shows everyone", () => {
    expect(limitPlayers(many, parseRolesParams({})).length).toBe(200);
    expect(limitPlayers(many, parseRolesParams({ limit: "400" })).length).toBe(400);
    expect(limitPlayers(many, parseRolesParams({ team: "Sydney" })).length).toBe(450);
    expect(limitPlayers(many, parseRolesParams({ q: "p1" })).length).toBe(450);
    expect(limitPlayers(many, parseRolesParams({}))[0].player_id).toBe("p0");   // keeps the order it is given
  });
});
