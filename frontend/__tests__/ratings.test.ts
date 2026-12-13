import { describe, expect, test } from "vitest";

import type { RatingPoint, RatingTeam } from "@/lib/api";
import {
  changeTone, defaultSelection, formatChange, formatRating, gameText, lineColours, ranked, nextSort, recentChange, seasonChange, slotName, sortClubs,
  toDisplay,
} from "@/lib/ratings";

const game = { opponent: "Geelong", venue: "M.C.G.", score_for: 92, score_against: 80, date: "2026-04-01" };
const point = (slot: string, change: number, kind: "game" | "bye" | "start" = "game"): RatingPoint => ({
  slot, rating: 1500, change, bye: kind === "bye", game: kind === "game" ? game : null,
});
const club = (team: string, rating: number, points: RatingPoint[] = []): RatingTeam => ({ team, rating, points });

describe("units", () => {
  test("points vs average, signed to one decimal with a true minus; Elo rounded", () => {
    expect(toDisplay(1617.3, "points", 0.128)).toBeCloseTo(15.01, 2);
    expect(formatRating(1617.3, "points", 0.128)).toBe("+15.0");
    expect(formatRating(1213.5, "points", 0.128)).toBe("−36.7");
    expect(formatRating(1617.3, "elo", 0.128)).toBe("1617");
    expect(formatRating(1617.3, "points", null)).toBe("1617"); // no scale stored yet: Elo
  });

  test("changes get an arrow; a change that rounds to nothing is a dash", () => {
    expect(formatChange(32, "points", 0.128)).toBe("▲ +4.1");
    expect(formatChange(-16, "elo", 0.128)).toBe("▼ −16");   // a true minus
    expect(formatChange(0.2, "points", 0.128)).toBe("–");
  });

  test("a change's tone follows its arrow, so colour and arrow always agree", () => {
    expect(changeTone("▲ +4.1")).toBe("up");
    expect(changeTone("▼ −16")).toBe("down");
    expect(changeTone("–")).toBe("flat");
  });
});

describe("the list", () => {
  test("ranked by latest rating, ties by name; every club is picked at first, highest first", () => {
    const teams = [club("Geelong", 1550), club("Adelaide", 1600), club("Sydney", 1600), club("Carlton", 1400)];

    expect(ranked(teams).map((t) => t.team)).toEqual(["Adelaide", "Sydney", "Geelong", "Carlton"]);
    expect(defaultSelection(teams)).toEqual(["Adelaide", "Sydney", "Geelong", "Carlton"]);
  });

  test("recent change sums the last three games, skipping byes and the start", () => {
    const t = club("Sydney", 1500, [
      point("start", 0, "start"), point("R1", 50), point("R2", 5), point("R3", 0, "bye"), point("R4", -3),
      point("R5", 10),
    ]);

    expect(recentChange(t)).toBe(12);
  });

  test("season change runs from the start of the season to the latest rating", () => {
    const t = club("Sydney", 1540, [
      { ...point("start", 0, "start"), rating: 1480 }, { ...point("R1", 50), rating: 1530 },
      { ...point("R2", 0, "bye"), rating: 1530 }, { ...point("R3", 10), rating: 1540 },
    ]);

    expect(seasonChange(t)).toBe(60);
    expect(seasonChange(club("Sydney", 1500))).toBe(0);
  });
});

describe("sorting the list", () => {
  const withChanges = (team: string, rating: number, start: number, recent: number[]): RatingTeam => club(team, rating, [
    { ...point("start", 0, "start"), rating: start }, ...recent.map((c, i) => point(`R${i + 1}`, c)),
  ]);
  const teams = [withChanges("A", 1600, 1550, [5]), withChanges("B", 1500, 1400, [-8]), withChanges("C", 1550, 1600, [12])];

  test("by rating, last 3 or season, largest or smallest first", () => {
    expect(sortClubs(teams, { key: "rating", dir: "desc" }).map((t) => t.team)).toEqual(["A", "C", "B"]);
    expect(sortClubs(teams, { key: "last3", dir: "desc" }).map((t) => t.team)).toEqual(["C", "A", "B"]);
    expect(sortClubs(teams, { key: "season", dir: "asc" }).map((t) => t.team)).toEqual(["C", "A", "B"]);
  });

  test("pressing the sorted heading flips it; a new heading starts largest first", () => {
    expect(nextSort({ key: "rating", dir: "desc" }, "rating")).toEqual({ key: "rating", dir: "asc" });
    expect(nextSort({ key: "rating", dir: "asc" }, "rating")).toEqual({ key: "rating", dir: "desc" });
    expect(nextSort({ key: "rating", dir: "asc" }, "season")).toEqual({ key: "season", dir: "desc" });
  });
});

describe("line colours", () => {
  test("every club wears its primary, even when two are close (no clash colours on this page)", () => {
    expect(lineColours(["Sydney", "St Kilda"])).toEqual({ Sydney: "#D3231A", "St Kilda": "#C8102E" });
    expect(lineColours(["Sydney", "Geelong"])).toEqual({ Sydney: "#D3231A", Geelong: "#1C3C63" });
  });
});

describe("tooltip words", () => {
  test("slot names", () => {
    expect(slotName("start")).toBe("Start of season");
    expect(slotName("R0")).toBe("Opening Round");
    expect(slotName("R7")).toBe("Round 7");
    expect(slotName("F1")).toBe("Finals week 1");
    expect(slotName("GF")).toBe("Grand Final");
  });

  test("the game behind a point", () => {
    expect(gameText(game)).toBe("Win vs Geelong Cats 92–80 at MCG");
    expect(gameText({ ...game, score_for: 70 })).toBe("Loss vs Geelong Cats 70–80 at MCG");
    expect(gameText({ ...game, score_for: 80 })).toBe("Draw vs Geelong Cats 80–80 at MCG");
  });
});

describe("ratingsStatus", () => {
  const game = { opponent: "Geelong", venue: "M.C.G.", score_for: 80, score_against: 70, date: "2026-03-20" };
  const pt = (slot: string, played: boolean) =>
    ({ slot, rating: 1500, change: 0, bye: !played, game: played ? game : null });
  const slots = [{ key: "start", label: "Start" }, { key: "R1", label: "Round 1" }, { key: "R2", label: "Round 2" },
    { key: "GF", label: "Grand Final" }];
  const history = (played: string[]) => ({
    slots, teams: [{ team: "Sydney", rating: 1500, points: slots.map((s) => pt(s.key, played.includes(s.key))) }],
  });

  test("pre-season, after the latest played slot, then final once the Grand Final is in", async () => {
    const { ratingsStatus } = await import("@/lib/ratings");
    expect(ratingsStatus(history([]))).toBe("Pre-season");
    expect(ratingsStatus(history(["R1"]))).toBe("After Round 1");
    expect(ratingsStatus(history(["R1", "R2"]))).toBe("After Round 2");
    expect(ratingsStatus(history(["R1", "R2", "GF"]))).toBe("Final");
  });
});
