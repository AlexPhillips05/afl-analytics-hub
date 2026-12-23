import { describe, expect, test } from "vitest";

import type { TrendRow } from "@/lib/api";
import {
  agrees, driverText, formatMeasure, parseTrendsParams, rankingsPlayerHref, trendsHref,
} from "@/lib/trends";

const row = (over: Partial<TrendRow> = {}): TrendRow => ({
  rank: 1, player_id: "p1", name: "Errol Gulden", team: "Sydney", positions: ["MID"], games: 9, season_value: 80,
  recent_value: 95, gap: 15, impact: 6, unusual: 2, drivers: [], projected_avg: 88, prior_games: 0, last_round: 9, games_missed: 0, ...over,
});

describe("params", () => {
  test("defaults and validation", () => {
    expect(parseTrendsParams({})).toEqual({
      view: "movers", direction: "up", window: 5, position: "ALL", limit: 30,
    });
    const p = parseTrendsParams({ season: "2026", round: "-1", view: "role", measure: "cba_share",
                                  direction: "down", window: "3", position: "mid", q: "  gul ", limit: "60" });
    expect(p).toEqual({ season: 2026, round: -1, view: "role", measure: "cba_share", direction: "down", window: 3,
                        position: "MID", q: "gul", limit: 60 });
    expect(parseTrendsParams({ view: "hot", window: "4", measure: "goals", direction: "x", limit: "7" })).toEqual(
      { view: "movers", direction: "up", window: 5, position: "ALL", limit: 30 });
    expect(parseTrendsParams({ view: "role", measure: "goals" }).measure).toBeUndefined(); // not a role measure
  });

  test("hrefs drop defaults and reset paging on change", () => {
    const p = parseTrendsParams({ season: "2027", limit: "60" });
    expect(trendsHref(p, {})).toBe("/fantasy/trends?season=2027&limit=60");
    expect(trendsHref(p, { view: "stats" })).toBe("/fantasy/trends?season=2027&view=stats");
    expect(trendsHref(parseTrendsParams({ view: "role", measure: "cba_share" }), { view: "points" }))
      .toBe("/fantasy/trends?view=points");                     // a view change drops the old measure
    expect(rankingsPlayerHref(2026, 5, "p1")).toBe("/fantasy?season=2026&round=5&player=p1");
  });
});

describe("formatting", () => {
  test("measures and drivers read in plain words", () => {
    expect(formatMeasure("cba_share", 0.584)).toBe("58%");
    expect(formatMeasure("time_on_ground", 84.2)).toBe("84%");
    expect(formatMeasure("fantasy_points", 95.04)).toBe("95.0");
    expect(formatMeasure("metres_gained", 412.6)).toBe("413");
    expect(formatMeasure("disposals", null)).toBe("—");
    expect(driverText({ measure: "cba_share", season: 0.12, recent: 0.58 })).toBe("CBA share 12% → 58%");
    expect(driverText({ measure: "fantasy_points", season: 74, recent: 96.4 })).toBe("Points 74.0 → 96.4");
  });

  test("the model agrees when its projection sits on the trend's side of the season average", () => {
    expect(agrees(row(), "up")).toBe(true);
    expect(agrees(row({ projected_avg: 78 }), "up")).toBe(false);
    expect(agrees(row({ projected_avg: 70 }), "down")).toBe(true);
    expect(agrees(row({ projected_avg: null }), "up")).toBeNull();
    expect(agrees(row({ projected_avg: 80.4 }), "up")).toBe(false);    // on the average: the model doesn't follow
    expect(agrees(row({ projected_avg: 79.6 }), "down")).toBe(false);
    expect(agrees(row({ projected_avg: 80.6 }), "up")).toBe(true);
  });
});
