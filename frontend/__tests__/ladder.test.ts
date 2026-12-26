import { describe, expect, test } from "vitest";

import type { Ladder, LadderTeam } from "@/lib/api";
import {
  afterChip, chance, defaultSortKey, finishSummary, ladderHref, likelyRange, nextLadderSort, ordinal, parseLadderRound, parseLadderSort, sortLadder, statusLabel,
} from "@/lib/ladder";

const base: Ladder = {
  season: 2027, finals_spots: 10, as_of: null, latest_round: null, status: "pre-season", projection_run: null,
  points_per_elo: null, after_round: null, source: null, teams: [],
};

describe("ladder helpers", () => {
  test("ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(
      ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd"]);
  });

  test("chances never claim certainty they don't have", () => {
    expect(chance(0)).toBe("–");
    expect(chance(0.0004)).toBe("<1%");
    expect(chance(0.314)).toBe("31%");
    expect(chance(0.9996)).toBe(">99%");
    expect(chance(1)).toBe("100%");
  });

  test("status label", () => {
    expect(statusLabel(base)).toBe("Pre-season");
    expect(statusLabel({ ...base, status: "in-progress", latest_round: "Round 6" })).toBe("After Round 6");
    expect(statusLabel({ ...base, status: "in-progress" })).toBe("In progress");
    expect(statusLabel({ ...base, status: "final" })).toBe("Final ladder");
  });

  test("the most likely range grows from the most likely place until it covers 80%", () => {
    const positions = [0.05, 0.3, 0.35, 0.2, 0.1];
    const r = likelyRange(positions);
    expect([r.from, r.to]).toEqual([2, 4]);
    expect(r.share).toBeCloseTo(0.85);
    const certain = likelyRange([0, 1, 0]);
    expect([certain.from, certain.to]).toEqual([2, 2]);
    expect(certain.share).toBeCloseTo(1);
  });

  test("finish summary for screen readers", () => {
    expect(finishSummary([0.05, 0.3, 0.35, 0.2, 0.1])).toBe("Most likely 3rd (35%); 85% chance of 2nd to 4th");
    expect(finishSummary([0, 1, 0])).toBe("Finishes 2nd");
  });

  test("a near-certain share never rounds up to 100%", () => {
    expect(finishSummary([0.9997, 0.0003])).toBe("Most likely 1st (>99%); >99% chance of 1st");
  });

  test("a single-place range is named once, not as a span", () => {
    expect(finishSummary([0.1, 0.85, 0.05])).toBe("Most likely 2nd (85%); 85% chance of 2nd");
  });
});

function row(team: string, o: Partial<LadderTeam> = {}, proj: Partial<NonNullable<LadderTeam["projection"]>> | null = {}): LadderTeam {
  return {
    rank: 0, team, played: 3, wins: 1, losses: 2, draws: 0, points_for: 250, points_against: 260, percentage: 96.2,
    points: 4, rating: 1500, finished: null, rank_change: null, ...o,
    projection: proj === null ? null : { expected_wins: 10, expected_points: 40, expected_percentage: 100, finals: 0.5,
                                         top4: 0.2, first: 0.05, positions: [1], ...proj },
  };
}
const ladderOf = (teams: LadderTeam[], status: Ladder["status"] = "in-progress"): Ladder => ({
  season: 2027, finals_spots: 10, as_of: null, latest_round: null, status, projection_run: null,
  points_per_elo: 0.128, after_round: null, source: null, teams,
});

describe("ladder sorting", () => {
  // API order is ladder order: Sydney, Geelong, Carlton, Richmond
  const teams = [
    row("Sydney", { points: 12, percentage: 130, rating: 1600 }, { expected_wins: 15, expected_points: 62, finals: 0.9 }),
    row("Geelong", { points: 8, percentage: 110, rating: 1650 }, { expected_wins: 16, expected_points: 60, finals: 0.95 }),
    row("Carlton", { points: 8, percentage: 90, rating: null }, { expected_wins: 9, finals: 0.3 }),
    row("Richmond", { points: 0, played: 0, percentage: 0, rating: 1400 }, null),
  ];
  const sorted = (key: string, dir: string) =>
    sortLadder(teams, parseLadderSort({ sort: key, dir }, ladderOf(teams))).map((t) => t.team);

  test("defaults: pre-season sorts by projected points, otherwise ladder order", () => {
    expect(defaultSortKey(ladderOf(teams, "pre-season"))).toBe("projpts");
    expect(defaultSortKey(ladderOf(teams))).toBe("pts");
    expect(defaultSortKey(ladderOf(teams.map((t) => ({ ...t, projection: null })), "pre-season"))).toBe("pts");
    expect(parseLadderSort({}, ladderOf(teams))).toEqual({ key: "pts", dir: "desc", isDefault: true });
  });

  test("the default order is the API order", () => {
    expect(sortLadder(teams, { key: "pts", dir: "desc", isDefault: true }).map((t) => t.team))
      .toEqual(["Sydney", "Geelong", "Carlton", "Richmond"]);
  });

  test("points ascending is the ladder reversed", () => {
    expect(sorted("pts", "asc")).toEqual(["Richmond", "Carlton", "Geelong", "Sydney"]);
  });

  test("numbers sort largest first, then smallest; missing values last both ways", () => {
    expect(sorted("projw", "desc")).toEqual(["Geelong", "Sydney", "Carlton", "Richmond"]);
    expect(sorted("projw", "asc")).toEqual(["Carlton", "Sydney", "Geelong", "Richmond"]);
    // Projected points count draws (two each), so they can order clubs differently from projected wins.
    expect(sorted("projpts", "desc")).toEqual(["Sydney", "Geelong", "Carlton", "Richmond"]);
    expect(sorted("rating", "desc")).toEqual(["Geelong", "Sydney", "Richmond", "Carlton"]);
    expect(sorted("rating", "asc")).toEqual(["Richmond", "Sydney", "Geelong", "Carlton"]);
    expect(sorted("pct", "asc")).toEqual(["Carlton", "Geelong", "Sydney", "Richmond"]);   // no games: last
  });

  test("ties keep the API order", () => {
    expect(sorted("w", "desc")).toEqual(["Sydney", "Geelong", "Carlton", "Richmond"]);   // all 1 win
  });

  test("club sorts by name A to Z first", () => {
    const first = parseLadderSort({ sort: "club" }, ladderOf(teams));
    expect(first.dir).toBe("asc");
    expect(sortLadder(teams, first).map((t) => t.team)).toEqual(["Carlton", "Geelong", "Richmond", "Sydney"]);
  });

  test("bad values fall back to the default", () => {
    expect(parseLadderSort({ sort: "nope", dir: "asc" }, ladderOf(teams)).isDefault).toBe(true);
    expect(parseLadderSort({ sort: "finals", dir: "sideways" }, ladderOf(teams))).toEqual({ key: "finals", dir: "desc", isDefault: false });
    const unprojected = ladderOf(teams.map((t) => ({ ...t, projection: null })));
    expect(parseLadderSort({ sort: "finals" }, unprojected)).toEqual({ key: "pts", dir: "desc", isDefault: true });
  });

  test("a heading flips its own sort and starts others in their first direction", () => {
    const current = { key: "finals", dir: "desc", isDefault: false } as const;
    expect(nextLadderSort(current, "finals")).toEqual({ key: "finals", dir: "asc" });
    expect(nextLadderSort(current, "club")).toEqual({ key: "club", dir: "asc" });
    expect(nextLadderSort(current, "pct")).toEqual({ key: "pct", dir: "desc" });
  });

  test("hrefs carry the sort, and leave the default out", () => {
    expect(ladderHref({ season: 2027, sort: { key: "finals", dir: "asc" }, defaultKey: "pts" }))
      .toBe("/ladder?season=2027&sort=finals&dir=asc");
    expect(ladderHref({ season: 2027, sort: { key: "pts", dir: "desc" }, defaultKey: "pts" })).toBe("/ladder?season=2027");
    expect(ladderHref({ season: 2027, sort: null, defaultKey: "pts" })).toBe("/ladder?season=2027");
  });
});

describe("ladder replays", () => {
  test("rounds parse from -1 to 30", () => {
    expect([parseLadderRound("-1"), parseLadderRound("8"), parseLadderRound("x"), parseLadderRound("99")])
      .toEqual([-1, 8, undefined, undefined]);
  });

  test("chip labels", () => {
    expect([afterChip(-1), afterChip(0), afterChip(8)]).toEqual(["Pre-season", "After OR", "After R8"]);
  });

  test("hrefs carry the round before the sort", () => {
    expect(ladderHref({ season: 2024, round: 8, sort: { key: "finals", dir: "desc" }, defaultKey: "pts" }))
      .toBe("/ladder?season=2024&round=8&sort=finals&dir=desc");
  });

  test("finished sorts 1st first, missing last, and needs a finish to be offered", () => {
    const teams = [row("Sydney", { finished: 3 }), row("Geelong", { finished: 1 }), row("Carlton", { finished: null })];
    const sort = parseLadderSort({ sort: "finished" }, ladderOf(teams));
    expect(sort).toEqual({ key: "finished", dir: "asc", isDefault: false });
    expect(sortLadder(teams, sort).map((t) => t.team)).toEqual(["Geelong", "Sydney", "Carlton"]);
    const none = ladderOf(teams.map((t) => ({ ...t, finished: null })));
    expect(parseLadderSort({ sort: "finished" }, none).isDefault).toBe(true);
  });
});
