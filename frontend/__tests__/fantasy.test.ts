import { describe, expect, test } from "vitest";

import type { FantasyPlayerRow } from "@/lib/api";
import {
  FANTASY_DEFAULTS, STAT_ROWS, boardScale, chanceStep, fantasyHref, listHref, formatChance, formatVorp, parseFantasyParams,
  positionTags, rangeGeometry, sortRows, sortValue, statusLabel, tierBreaks, tierCuts, shortName,
  workingRows, boardQuery,
  roundLabel, boardGroups, fantasyExportHref, mergeTaken,
} from "@/lib/fantasy";

const row = (over: Partial<FantasyPlayerRow> = {}): FantasyPlayerRow => ({
  player_id: "p", name: "N", team: "Carlton", positions: ["MID"], position_fallback: false, games_so_far: 0,
  avg_so_far: null, expected_games_remaining: 20, expected_rest_avg: 90, expected_season_avg: 90,
  expected_season_total: 1800, season_avg_p10: 80, season_avg_p90: 100, season_total_p10: 1600,
  season_total_p90: 2000, chance_next: 0.9, af_proj_avg: 88, af_status: null, ppr: 90, vorp: 5, vorp_position: "MID",
  rank: 1, ...over,
});

describe("parseFantasyParams", () => {
  test("defaults", () => {
    expect(parseFantasyParams({})).toMatchObject({
      leagueSize: 10, def: 2, mid: 3, ruc: 1, fwd: 2, bench: 4, sort: "avg", position: "ALL", view: "rankings",
    });
    expect(FANTASY_DEFAULTS.leagueSize).toBe(10);
  });
  test("valid values", () => {
    const s = parseFantasyParams({
      league_size: "12", def: "3", mid: "8", ruc: "2", fwd: "6", bench: "0", sort: "vorp", position: "ruc",
      view: "round", season: "2026", round: "5", player: "abc", all: "1",
    });
    expect(s).toMatchObject({
      leagueSize: 12, def: 3, mid: 8, ruc: 2, fwd: 6, bench: 0, sort: "vorp", position: "RUC", view: "round",
      season: 2026, round: 5, player: "abc", all: true,
    });
  });
  test("invalid and out-of-range fall back", () => {
    const s = parseFantasyParams({
      league_size: "11", def: "7", mid: "9", ruc: "x", fwd: "2.5", bench: "9", sort: "bogus", position: "GK",
      view: "x", season: "abc", round: "-2",
    });
    expect(s).toMatchObject({
      leagueSize: 10, def: 2, mid: 3, ruc: 1, fwd: 2, bench: 4, sort: "avg", position: "ALL", view: "rankings",
    });
    expect(s.season).toBeUndefined();
    expect(s.round).toBeUndefined();
    expect(parseFantasyParams({ league_size: "5" }).leagueSize).toBe(10);
    expect(parseFantasyParams({ league_size: "22" }).leagueSize).toBe(10);
  });
  test("round -1 is the pre-season projection", () => {
    expect(parseFantasyParams({ round: "-1" }).round).toBe(-1);
    expect(fantasyHref(parseFantasyParams({ round: "-1" }))).toBe("/fantasy?round=-1");
  });
  test("accepts URLSearchParams and array values", () => {
    expect(parseFantasyParams(new URLSearchParams("sort=total")).sort).toBe("total");
    expect(parseFantasyParams({ sort: ["vorp", "avg"] }).sort).toBe("vorp");
    expect(parseFantasyParams({ sort: "af" }).sort).toBe("avg");          // retired AF sort
  });
});

describe("listHref", () => {
  test("keeps season, position, q and league settings only", () => {
    const s = parseFantasyParams({ season: "2027", sort: "vorp", position: "def", q: "dai", mid: "4", round: "3", draft: "1", basis: "game" });
    expect(listHref(s)).toBe("/fantasy/list?position=DEF&mid=4&q=dai&basis=game");
    expect(listHref(parseFantasyParams({}))).toBe("/fantasy/list");
    expect(listHref(s, { position: "ALL", q: undefined })).toBe("/fantasy/list?mid=4&basis=game");
  });
});

describe("fantasyHref", () => {
  test("defaults are omitted", () => {
    expect(fantasyHref(parseFantasyParams({}))).toBe("/fantasy");
  });
  test("overrides and round trip", () => {
    const base = parseFantasyParams({});
    const href = fantasyHref(base, { season: 2026, round: 3, sort: "vorp", position: "DEF", mid: 4, all: true });
    expect(href).toBe("/fantasy?season=2026&round=3&sort=vorp&position=DEF&mid=4&all=1");
    const back = parseFantasyParams(new URLSearchParams(href.split("?")[1]));
    expect(back).toMatchObject({ season: 2026, round: 3, sort: "vorp", position: "DEF", mid: 4, all: true });
    expect(fantasyHref(back)).toBe(href);
  });
  test("setting back to a default drops it", () => {
    const s = parseFantasyParams({ sort: "total", view: "round" });
    expect(fantasyHref(s, { sort: "avg", view: "rankings" })).toBe("/fantasy");
  });
  test("player", () => {
    expect(fantasyHref(parseFantasyParams({}), { player: "x1" })).toBe("/fantasy?player=x1");
  });
});

describe("sorting", () => {
  const rows = [
    row({ player_id: "a", expected_season_avg: 80, af_proj_avg: null, vorp: 1, expected_season_total: 1500 }),
    row({ player_id: "b", expected_season_avg: null, af_proj_avg: 95, vorp: 9, expected_season_total: 1000 }),
    row({ player_id: "c", expected_season_avg: 100, af_proj_avg: 90, vorp: -2, expected_season_total: 2000 }),
  ];
  test("sortValue", () => {
    expect(sortValue(rows[1], "avg")).toBeNull();
    expect(sortValue(rows[1], "vorp")).toBe(9);
    expect(sortValue(rows[1], "total")).toBe(1000);
    expect(sortValue(rows[1], "last")).toBeNull();                       // no last season's average sent
    expect(sortValue(row({ last_season_avg: 104.2 }), "last")).toBe(104.2);
  });
  test("last season's average: sorted on the page, the API asked for the default order", () => {
    const withLast = [row({ player_id: "x", last_season_avg: 90 }), row({ player_id: "y", last_season_avg: null }),
      row({ player_id: "z", last_season_avg: 110 })];
    expect(sortRows(withLast, "last").map((r) => r.player_id)).toEqual(["z", "x", "y"]);
    expect(boardQuery(parseFantasyParams({ sort: "last" })).sort).toBe("avg");
    expect(parseFantasyParams({ sort: "last" }).sort).toBe("last");
  });
  test("sortRows descending, nulls last, no mutation", () => {
    const ids = (s: Parameters<typeof sortRows>[1]) => sortRows(rows, s).map((r) => r.player_id);
    expect(ids("avg")).toEqual(["c", "a", "b"]);
    expect(ids("vorp")).toEqual(["b", "a", "c"]);
    expect(ids("total")).toEqual(["c", "a", "b"]);
    expect(rows.map((r) => r.player_id)).toEqual(["a", "b", "c"]);
  });
});

describe("tierBreaks", () => {
  const even = (n: number, step = 0.1, start = 100) => Array.from({ length: n }, (_, i) => start - i * step);
  test("one big gap gives one break", () => {
    const v = [...even(15, 0.1, 110), ...even(15, 0.1, 100)];
    expect(tierBreaks(v, "avg")).toEqual([14]);
  });
  test("no gaps, no breaks", () => {
    expect(tierBreaks(even(20), "avg")).toEqual([]);
    expect(tierBreaks([], "avg")).toEqual([]);
  });
  test("gap below the minimum is ignored", () => {
    const v = [...even(10, 0.01, 100), ...even(10, 0.01, 99.5)];
    expect(tierBreaks(v, "avg")).toEqual([]);
  });
  test("minimum gap boundary per sort", () => {
    const at = (gap: number) => [...even(12, 0.01, 100 + gap + 0.11), ...even(12, 0.01, 100)];
    expect(tierBreaks(at(1.0), "avg")).toEqual([11]);
    expect(tierBreaks(at(0.9), "avg")).toEqual([]);
    expect(tierBreaks(at(1.0), "vorp")).toEqual([11]);
    expect(tierBreaks(at(19), "total")).toEqual([]);
    expect(tierBreaks(at(20), "total")).toEqual([11]);
  });
  test("an ordinary break inside the first 8 waits", () => {
    // A 2.1-point drop: a normal break, not an exceptional one (under 3 points).
    const v = [...even(5, 0.1, 102.5), ...even(15, 0.1, 100)];
    expect(tierBreaks(v, "avg")).toEqual([]);
  });
  test("an exceptional gap breaks inside the first 8", () => {
    const v = [...even(5, 0.1, 110), ...even(15, 0.1, 100)];
    expect(tierBreaks(v, "avg")).toEqual([4]);
    expect(tierBreaks([...even(3, 0.1, 110), ...even(15, 0.1, 100)], "avg")).toEqual([2]);
  });
  test("an exceptional gap still waits for 3 players", () => {
    expect(tierBreaks([...even(2, 0.1, 110), ...even(15, 0.1, 100)], "avg")).toEqual([]);
    expect(tierBreaks([...even(1, 0.1, 110), ...even(15, 0.1, 100)], "avg")).toEqual([]);
  });
  test("an exceptional gap needs 3x the local median and 3 points (60 for totals)", () => {
    // 5 points against gaps of 2: twice the median but not three times.
    expect(tierBreaks([...even(5, 2, 120), ...even(15, 2, 107)], "avg")).toEqual([]);
    expect(tierBreaks([...even(5, 1, 2000), ...even(15, 1, 1930)], "total")).toEqual([4]);
    expect(tierBreaks([...even(5, 1, 2000), ...even(15, 1, 1945)], "total")).toEqual([]);
  });
  test("a break at exactly 8 players is allowed", () => {
    const v = [...even(8, 0.1, 110), ...even(20, 0.1, 100)];
    expect(tierBreaks(v, "avg")).toEqual([7]);
  });
  test("a break is forced after 25", () => {
    expect(tierBreaks(even(60, 0.1), "avg")).toEqual([24, 49]);
  });
  test("a natural break resets the forced count", () => {
    const v = [...even(10, 0.1, 120), ...even(40, 0.1, 100)];
    expect(tierBreaks(v, "avg")).toEqual([9, 34]);
  });
  test("a forced cut goes to the largest gap among the tier's last 10 rows, and is soft when it's no real drop", () => {
    // 30 players 0.1 apart except a 0.5 gap after the 19th (index 18): inside the last 10 of the first 25.
    const v = Array.from({ length: 30 }, (_, i) => 100 - i * 0.1 - (i > 18 ? 0.4 : 0));
    expect(tierCuts(v, "avg")).toEqual([{ index: 18, drop: expect.closeTo(0.5, 9), soft: true }]);
  });
  test("a forced cut at a gap of the minimum or more is genuine", () => {
    // Gaps of 1.2 everywhere: never twice the local median, so only the cap cuts, but each cut is a real drop.
    const v = Array.from({ length: 30 }, (_, i) => 200 - i * 1.2);
    expect(tierCuts(v, "avg")).toEqual([{ index: 24, drop: expect.closeTo(1.2, 9), soft: false }]);
  });
  test("a forced cut never splits values that print the same", () => {
    // 40 players all on 90.0 (to one decimal) except the last 5, which drop 0.04 at a time from 89.9.
    const v = [...Array.from({ length: 35 }, (_, i) => 90.02 - i * 0.001), ...even(5, 0.04, 89.9)];
    expect(tierBreaks(v, "avg")).toEqual([34]);
    // Totals print whole numbers: 1500.2 and 1499.8 both print as 1500.
    const t = [...Array.from({ length: 30 }, () => 1500.2), 1499.8, 1490];
    expect(tierBreaks(t, "total")).toEqual([30]);
  });
});


describe("boardScale and rangeGeometry", () => {
  test("20 to 140 whenever every row fits inside it", () => {
    const rows = [
      row({ season_avg_p10: 63.2, season_avg_p90: 90 }), row({ season_avg_p10: 21, season_avg_p90: 139.5 }),
    ];
    expect(boardScale(rows)).toEqual({ min: 20, max: 140 });
    expect(boardScale([])).toEqual({ min: 20, max: 140 });
    expect(boardScale([row({ season_avg_p10: null, season_avg_p90: null })])).toEqual({ min: 20, max: 140 });
  });
  test("widens to tens when a row runs past either end, so no bar is cut off", () => {
    const rows = [row({ season_avg_p10: 12, season_avg_p90: 60 }), row({ season_avg_p10: 90, season_avg_p90: 141 })];
    expect(boardScale(rows)).toEqual({ min: 10, max: 150 });
  });
  test("geometry in percent, clamped", () => {
    const scale = { min: 40, max: 140 };
    expect(rangeGeometry(row({ season_avg_p10: 60, season_avg_p90: 100, expected_season_avg: 80 }), scale))
      .toEqual({ low: 20, high: 60, expected: 40, openLow: false });
    expect(rangeGeometry(row({ season_avg_p10: 30, season_avg_p90: 150, expected_season_avg: 200 }), scale))
      .toEqual({ low: 0, high: 100, expected: 100, openLow: true });
  });
  test("null when there is no range", () => {
    expect(rangeGeometry(row({ season_avg_p10: null }), { min: 40, max: 140 })).toBeNull();
    expect(rangeGeometry(row({ expected_season_avg: null }), { min: 40, max: 140 })).toBeNull();
  });
});

describe("formatting", () => {
  test("formatVorp", () => {
    expect(formatVorp(3.24)).toBe("+3.2");
    expect(formatVorp(-3.24)).toBe("−3.2");
    expect(formatVorp(0)).toBe("0.0");
    expect(formatVorp(-0.01)).toBe("0.0");
  });
  test("formatChance", () => {
    expect(formatChance(0.9)).toBe("90%");
    expect(formatChance(0)).toBe("–");
    expect(formatChance(0.001)).toBe("<1%");
    expect(formatChance(null)).toBe("—");
  });
  test("positionTags", () => {
    expect(positionTags(row({ positions: ["MID", "FWD"] }))).toEqual(["MID", "FWD"]);
  });
  test("statusLabel", () => {
    expect(["selected", "bench", "emergency", "expected"].map(statusLabel))
      .toEqual(["Selected", "Bench", "Emergency", "Expected"]);
  });
});

describe("working", () => {
  test("STAT_ROWS weights", () => {
    expect(STAT_ROWS.map((s) => [s.key, s.weight])).toEqual([
      ["kicks", 3], ["handballs", 2], ["marks", 3], ["tackles", 4], ["frees_for", 1], ["frees_against", -3],
      ["hitouts", 1], ["goals", 6], ["behinds", 1],
    ]);
  });
  test("workingRows sums subtotals", () => {
    const w = workingRows({ kicks: 10, handballs: 8, marks: 4, tackles: 3, frees_for: 1, frees_against: 1, hitouts: 0,
      goals: 1, behinds: 0.5 });
    expect(w.rows).toHaveLength(9);
    expect(w.rows[0]).toEqual({ label: "Kicks", count: 10, weight: 3, subtotal: 30 });
    expect(w.rows[5]).toMatchObject({ label: "Frees against", weight: -3, subtotal: -3 });
    expect(w.total).toBeCloseTo(30 + 16 + 12 + 12 + 1 - 3 + 0 + 6 + 0.5);
  });
  test("missing stats count as zero", () => {
    expect(workingRows({}).total).toBe(0);
  });
});

describe("chanceStep", () => {
  test("boundaries", () => {
    const inputs = [0, 0.049, 0.05, 0.399, 0.4, 0.699, 0.7, 0.899, 0.9, 1];
    expect(inputs.map(chanceStep)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });
});

describe("boardQuery", () => {
  test("defaults send only the league settings", () => {
    expect(boardQuery(parseFantasyParams({}))).toEqual({
      sort: "avg", league_size: 10, def: 2, mid: 3, ruc: 1, fwd: 2, bench: 4,
    });
  });
  test("flex is sent only when above 0, and parsed, limited and written to the URL", () => {
    expect(boardQuery(parseFantasyParams({ flex: "2" }))).toMatchObject({ flex: 2 });
    expect(parseFantasyParams({ flex: "5" }).flex).toBe(0);
    expect(parseFantasyParams({ flex: "x" }).flex).toBe(0);
    expect(parseFantasyParams({ flex: "4" }).flex).toBe(4);
    expect(fantasyHref(parseFantasyParams({ flex: "1" }))).toBe("/fantasy?flex=1");
    expect(fantasyHref(parseFantasyParams({}))).toBe("/fantasy");
  });
  test("a retired AF sort asks for the default order; ALL sends no position", () => {
    const q = boardQuery(parseFantasyParams({ sort: "af", position: "all" }));
    expect(q.sort).toBe("avg");
    expect(q).not.toHaveProperty("position");
  });
  test("real sorts, positions and settings pass through", () => {
    expect(boardQuery(parseFantasyParams({ sort: "vorp", position: "RUC", league_size: "12", bench: "0" })))
      .toMatchObject({ sort: "vorp", position: "RUC", league_size: 12, bench: 0 });
  });
});

describe("roundLabel", () => {
  test("pre-season, Opening Round and rounds", () => {
    expect(roundLabel(-1)).toBe("Pre-season");
    expect(roundLabel(0)).toBe("Opening Round");
    expect(roundLabel(12)).toBe("Round 12");
  });
});

describe("shortName", () => {
  test("the whole name when it fits the phone budget", () => {
    expect(shortName("Max Hall")).toBe("Max Hall");
    expect(shortName("Sam Walsh")).toBe("Sam Walsh");
    expect(shortName("Zak Butters")).toBe("Z. Butters"); // 11 characters: over the budget of 9
  });
  test("initial + the rest of the name when it doesn't", () => {
    expect(shortName("Jordan Dawson")).toBe("J. Dawson");
    expect(shortName("Lachlan McAndrew")).toBe("L. McAndrew");
    expect(shortName("Jordan De Goey")).toBe("J. De Goey");
    expect(shortName("Nasiah Wanganeen-Milera")).toBe("N. Wanganeen-Milera");
  });
  test("a single long word is left whole (it wraps rather than being cut)", () => {
    expect(shortName("Wanganeen-Milerafield")).toBe("Wanganeen-Milerafield");
    expect(shortName("Jordan Dawson", 20)).toBe("Jordan Dawson");
  });
});

describe("draft param and export href", () => {
  test("draft=1 parses and survives fantasyHref", () => {
    const p = parseFantasyParams({ draft: "1", sort: "vorp" });
    expect(p.draft).toBe(true);
    expect(fantasyHref(p)).toBe("/fantasy?sort=vorp&draft=1");
    expect(parseFantasyParams({}).draft).toBe(false);
  });
  test("the export href keeps the board settings but not the open player or Show all", () => {
    const p = parseFantasyParams({ season: "2027", position: "MID", player: "x", all: "1", q: "dai" });
    expect(fantasyExportHref(p)).toBe("/fantasy/export?season=2027&position=MID&q=dai");
  });
});

describe("mergeTaken", () => {
  const r = (id: string, avg: number) => row({ player_id: id, expected_season_avg: avg });
  test("taken rows go into the tier their value falls in, after equal available rows; starts recount", () => {
    const groups = [
      { label: "Tier 1", rows: [r("a", 110), r("b", 100)], start: 0 },
      { label: "Tier 2", rows: [r("c", 90), r("d", 80)], start: 2 },
    ];
    const merged = mergeTaken(groups, [r("t1", 100), r("t2", 85), r("t3", 200), r("t4", 10)], "avg");
    expect(merged.map((g) => g.rows.map((x) => x.player_id))).toEqual([["t3", "a", "b", "t1"], ["c", "t2", "d", "t4"]]);
    expect(merged.map((g) => g.start)).toEqual([0, 4]);
  });
  test("boardGroups is the board's tiering (unchanged behaviour)", () => {
    expect(boardGroups([], "avg")).toEqual([]);
  });
});

describe("VORP basis param", () => {
  test("basis=game parses, survives fantasyHref and goes to the API query", () => {
    const p = parseFantasyParams({ basis: "game" });
    expect(p.basis).toBe("game");
    expect(fantasyHref(p)).toBe("/fantasy?basis=game");
    expect(boardQuery(p).basis).toBe("game");
    expect(parseFantasyParams({ basis: "week" }).basis).toBe("round");
    expect(fantasyHref(parseFantasyParams({}))).toBe("/fantasy");
  });
});

test("positional starters can be 0 (e.g. a FLEX-only league)", () => {
  const p = parseFantasyParams({ def: "0", mid: "0", ruc: "0", fwd: "0", flex: "2" });
  expect([p.def, p.mid, p.ruc, p.fwd, p.flex]).toEqual([0, 0, 0, 0, 2]);
  expect(boardQuery(p)).toMatchObject({ def: 0, mid: 0, ruc: 0, fwd: 0, flex: 2 });
});

test("sorting by the chance of 100+ is done by the page, not the API", () => {
  const params = parseFantasyParams(new URLSearchParams("sort=hundred"));
  expect(params.sort).toBe("hundred");
  expect(boardQuery(params).sort).toBe("avg");
});
