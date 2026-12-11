import { describe, expect, test } from "vitest";

import type { SeasonInfo } from "@/lib/api";
import { byes, firstWithGames, parseTipsQuery, roundStatus, sourceFor } from "@/lib/home";
import { BACKTEST_2026, CORRECT, LOCKED, UPCOMING } from "@/lib/samples";

const SEASONS: SeasonInfo[] = [
  { season: 2027, sources: ["live"] },
  { season: 2026, sources: ["backtest"] },
];

describe("parseTipsQuery", () => {
  test("reads whole numbers and ignores anything else", () => {
    expect(parseTipsQuery({ season: "2027", round: "1" })).toEqual({ season: 2027, round: 1 });
    expect(parseTipsQuery({ season: "abc", round: "-1" })).toEqual({ season: undefined, round: undefined });
    expect(parseTipsQuery({ season: ["2026", "2027"] })).toEqual({ season: 2026, round: undefined });
    expect(parseTipsQuery({})).toEqual({ season: undefined, round: undefined });
  });
});

describe("sourceFor", () => {
  test("live by default and for seasons with live tips; backtest for backtest-only seasons", () => {
    expect(sourceFor(SEASONS, undefined)).toBe("live");
    expect(sourceFor(SEASONS, 2027)).toBe("live");
    expect(sourceFor(SEASONS, 2026)).toBe("backtest");
    expect(sourceFor(SEASONS, 1999)).toBe("live"); // unknown: the API answers 404
  });
});

describe("roundStatus", () => {
  test("upcoming, in progress, complete", () => {
    expect(roundStatus([UPCOMING, UPCOMING])).toBe("Upcoming");
    expect(roundStatus([LOCKED, UPCOMING])).toBe("In progress");
    expect(roundStatus([CORRECT, UPCOMING])).toBe("In progress");
    expect(roundStatus([CORRECT, CORRECT])).toBe("Complete");
  });
});

describe("firstWithGames", () => {
  test("skips nulls and seasons with no scored games", () => {
    const empty2027 = { ...BACKTEST_2026, season: 2027, source: "live" as const, games: 0, tips_correct: 0 };
    expect(firstWithGames(empty2027, BACKTEST_2026)).toBe(BACKTEST_2026);
    expect(firstWithGames(null, BACKTEST_2026)).toBe(BACKTEST_2026);
    expect(firstWithGames(empty2027, null)).toBeNull();
  });
});

describe("byes", () => {
  const CLUBS = ["Sydney", "Geelong", "Richmond", "Carlton", "Footscray", "Adelaide"];
  const games = [
    { home_team: "Sydney", away_team: "Geelong" },
    { home_team: "Carlton", away_team: "Adelaide" },
  ];

  test("a home-and-away round's byes are the season's clubs that don't play, by club name", () => {
    // Footscray displays as "Western Bulldogs", so it sorts after Richmond.
    expect(byes("Round 12", games, CLUBS)).toEqual(["Richmond", "Footscray"]);
  });

  test("a full round has no byes", () => {
    expect(byes("Round 3", games, ["Sydney", "Geelong", "Carlton", "Adelaide"])).toEqual([]);
  });

  test("the Opening Round counts: clubs that don't play it are on a bye", () => {
    expect(byes("Opening Round", games, CLUBS)).toEqual(["Richmond", "Footscray"]);
  });

  test("finals have no byes: clubs sitting those out aren't on a bye", () => {
    for (const name of ["Finals Week 1", "Wildcard Finals", "Grand Final"]) {
      expect(byes(name, games, CLUBS)).toEqual([]);
    }
  });
});
