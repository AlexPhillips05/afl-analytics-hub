import { describe, expect, test } from "vitest";

import type { BrownlowPlayer, BrownlowSheet } from "@/lib/api";
import {
  awaitingVotes, formatChance, nextSheetSort, parseSheetSort, rangeGeometry, rangeScale, sheetHref, sheetSubline, sortPlayers, statusLabel, voteStep,
} from "@/lib/brownlow";

const sheet = (over: Partial<BrownlowSheet> = {}): BrownlowSheet => ({
  season: 2026, round: 12, source: "backtest", simulations: 10000, generated_at: "2026-06-01T00:00:00Z",
  counted: false, winners: [], rounds: [], players: [], ...over,
});

describe("voteStep", () => {
  test("boundaries", () => {
    const inputs = [0, 0.099, 0.1, 0.499, 0.5, 1.499, 1.5, 2.499, 2.5, 5];
    expect(inputs.map(voteStep)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });
});

describe("rangeScale", () => {
  const p = (high: number, actual: number | null = null) => ({ high, actual_votes: actual });
  test("rounds the largest high up to the next 10, minimum 10", () => {
    expect(rangeScale([])).toBe(10);
    expect(rangeScale([p(3.2)])).toBe(10);
    expect(rangeScale([p(10)])).toBe(10);
    expect(rangeScale([p(10.1), p(4)])).toBe(20);
    expect(rangeScale([p(14.9)])).toBe(20);
  });
  test("counts actual votes too", () => {
    expect(rangeScale([p(8, 23)])).toBe(30);
  });
});

describe("rangeGeometry", () => {
  test("percentages of the bar", () => {
    expect(rangeGeometry({ low: 5, high: 15, expected_total: 10, actual_votes: 20 }, 20))
      .toEqual({ low: 25, high: 75, expected: 50, actual: 100 });
  });
  test("no actual votes", () => {
    expect(rangeGeometry({ low: 0, high: 5, expected_total: 2, actual_votes: null }, 10).actual).toBeNull();
  });
});

describe("awaitingVotes", () => {
  const player = (statuses: string[]) => ({ cells: statuses.map((status, i) => ({
    round: i + 1, status, expected_votes: null, actual_votes: null, fixture_id: null })) });
  test("true only when some played game still awaits its coaches votes", () => {
    expect(awaitingVotes(sheet())).toBe(false);
    expect(awaitingVotes(sheet({ players: [player(["played", "dnp", "projected"])] as BrownlowSheet["players"] })))
      .toBe(false);
    expect(awaitingVotes(sheet({ players: [player(["played"]), player(["played", "awaiting"])] as BrownlowSheet["players"] })))
      .toBe(true);
  });
});

describe("status and subline", () => {
  test("label follows the source", () => {
    expect(statusLabel(sheet({ source: "live" }))).toBe("LIVE");
    expect(statusLabel(sheet({ source: "backtest" }))).toBe("BACKTEST");
  });
  test("subline", () => {
    expect(sheetSubline(sheet())).toBe("The count as the model saw it after Round 12, from 10,000 simulated seasons.");
    expect(sheetSubline(sheet({ round: 0 }))).toBe(
      "The count as the model saw it after the Opening Round, from 10,000 simulated seasons.");
    expect(sheetSubline(sheet({ counted: true }))).toBe(
      "The count as the model saw it after Round 12, from 10,000 simulated seasons. "
      + "2026 has been counted: actual votes are shown below each projection.");
  });
});

describe("sheetHref", () => {
  test("builds the link", () => {
    expect(sheetHref({ season: 2026, round: 12, games: 9, fixtureId: "abc" }))
      .toBe("/brownlow?season=2026&round=12&games=9#game-abc");
    expect(sheetHref({ season: 2026, round: 12, games: 12 })).toBe("/brownlow?season=2026&round=12&games=12");
  });
  test("carries the picked player after the games round", () => {
    expect(sheetHref({ season: 2026, round: 12, games: 9, player: "CD_I1", fixtureId: "abc", sort: { key: "win", dir: "asc" } }))
      .toBe("/brownlow?season=2026&round=12&games=9&player=CD_I1&sort=win&dir=asc#game-abc");
  });
});

describe("sheetHref with a sort", () => {
  test("carries sort and dir, before the game anchor", () => {
    expect(sheetHref({ season: 2026, round: 12, games: 9, sort: { key: "win", dir: "asc" } }))
      .toBe("/brownlow?season=2026&round=12&games=9&sort=win&dir=asc");
    expect(sheetHref({ season: 2026, round: 12, games: 9, fixtureId: "abc", sort: { key: "top3", dir: "desc" } }))
      .toBe("/brownlow?season=2026&round=12&games=9&sort=top3&dir=desc#game-abc");
    expect(sheetHref({ season: 2026, round: 12, sort: { key: "diff", dir: "desc" } }))
      .toBe("/brownlow?season=2026&round=12&sort=diff&dir=desc");
  });
});

describe("parseSheetSort and nextSheetSort", () => {
  test("ignores unknown values", () => {
    expect(parseSheetSort(undefined, "asc")).toBeUndefined();
    expect(parseSheetSort("nope", "asc")).toBeUndefined();
    expect(parseSheetSort("win", "sideways")).toEqual({ key: "win", dir: "desc" });
    expect(parseSheetSort("diff", "asc")).toEqual({ key: "diff", dir: "asc" });
  });
  test("largest first, then flips", () => {
    expect(nextSheetSort(undefined, "win")).toEqual({ key: "win", dir: "desc" });
    expect(nextSheetSort({ key: "win", dir: "desc" }, "win")).toEqual({ key: "win", dir: "asc" });
    expect(nextSheetSort({ key: "win", dir: "asc" }, "top3")).toEqual({ key: "top3", dir: "desc" });
  });
});

describe("sortPlayers", () => {
  const p = (id: string, over: Partial<BrownlowPlayer>): BrownlowPlayer => ({
    player_id: id, name: id, team: "Collingwood", votes_so_far: 0, expected_total: 5, low: 1, high: 9, p_win: 0.1,
    p_top3: 0.2, ineligible: false, actual_votes: null, ...over,
  });
  const ids = (xs: BrownlowPlayer[]) => xs.map((x) => x.player_id).join("");

  test("no sort keeps the order", () => {
    const xs = [p("a", {}), p("b", {})];
    expect(sortPlayers(xs, undefined)).toBe(xs);
  });
  test("sorts largest or smallest first, ties in API order", () => {
    const xs = [p("a", { p_top3: 0.5 }), p("b", { p_top3: 0.9 }), p("c", { p_top3: 0.5 })];
    expect(ids(sortPlayers(xs, { key: "top3", dir: "desc" }))).toBe("bac");
    expect(ids(sortPlayers(xs, { key: "top3", dir: "asc" }))).toBe("acb");
    expect(ids(xs.map((x) => x))).toBe("abc");
  });
  test("an ineligible player's win sinks when largest first", () => {
    const xs = [p("a", { p_win: null, ineligible: true }), p("b", { p_win: 0.01 }), p("c", { p_win: 0.3 })];
    expect(ids(sortPlayers(xs, { key: "win", dir: "desc" }))).toBe("cba");
    expect(ids(sortPlayers(xs, { key: "win", dir: "asc" }))).toBe("abc");
  });
  test("actual and diff put missing values last in both directions", () => {
    const xs = [p("a", {}), p("b", { actual_votes: 4, expected_total: 9 }), p("c", { actual_votes: 12, expected_total: 9 })];
    expect(ids(sortPlayers(xs, { key: "actual", dir: "desc" }))).toBe("cba");
    expect(ids(sortPlayers(xs, { key: "actual", dir: "asc" }))).toBe("bca");
    expect(ids(sortPlayers(xs, { key: "diff", dir: "desc" }))).toBe("cba");
    expect(ids(sortPlayers(xs, { key: "diff", dir: "asc" }))).toBe("bca");
  });
});

describe("formatChance", () => {
  test("never rounds a possibility to 0 or a near-certainty to 100", () => {
    expect([0, 0.001, 0.004, 0.005, 0.5, 0.994, 0.995, 0.999, 1].map(formatChance))
      .toEqual(["–", "<1%", "<1%", "1%", "50%", "99%", ">99%", ">99%", "100%"]);
  });
});

describe("formatMiss", () => {
  test("signs the miss with a true minus and one decimal", async () => {
    const { formatMiss } = await import("@/lib/brownlow");
    expect(formatMiss(14.94)).toBe("+14.9");
    expect(formatMiss(-3)).toBe("−3.0");
    expect(formatMiss(0.04)).toBe("0.0");
  });
});

test("the sheet's limit: whole pages of 25 up to 50, else the first; only a longer sheet is in the URL", async () => {
  const { parseSheetLimit, sheetHref } = await import("@/lib/brownlow");
  expect([undefined, "25", "50", "75", "30", "0", "x"].map(parseSheetLimit)).toEqual([25, 25, 50, 25, 25, 25, 25]);
  expect(sheetHref({ season: 2026, round: 2, limit: 25 })).toBe("/brownlow?season=2026&round=2");
  expect(sheetHref({ season: 2026, round: 2, limit: 50 })).toBe("/brownlow?season=2026&round=2&limit=50");
});
