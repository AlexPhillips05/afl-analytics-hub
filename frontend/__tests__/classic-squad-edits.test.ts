import { expect, test } from "vitest";

import cases from "../../data_pipeline/tests/fantasy_classic/price_cases.json";
import { averageOf, expectedGain, nextPrice, withEdit } from "@/lib/classic-squad/edits";

import { player } from "./classic-squad-helpers";

test.each(cases)("price after a game, as the pipeline works it out: $old", ({ old, scores, magic, price }) => {
  expect(nextPrice(old, scores, magic)).toBeCloseTo(price, 2);
});

test("a price moves only as far as he is likely to play", () => {
  const sure = expectedGain(500_000, [], [{ chance: 1, score: 80 }], [10_000]);
  expect(sure).toBeGreaterThan(0);
  expect(expectedGain(500_000, [], [{ chance: 0.5, score: 80 }], [10_000])).toBeCloseTo(sure / 2);
  expect(expectedGain(500_000, [], [null, { chance: 0, score: 80 }], [10_000])).toBe(0);
});

test("two games by hand: both ways the first can go, each round's own magic number", () => {
  // Plays (0.5): latest scores 80, 90, 60, a fifth of the weight missing: 0.8 x 500,000 + 2,500 x 62.667 = 556,667;
  // then 100, 80, 90, 60, a fifteenth missing: 0.76667 x 556,667 + 2,250 x 80.667 = 608,278.
  // Misses: then 100, 90, 60: 0.8 x 500,000 + 2,250 x 69.333 = 556,000. The mean is 582,139.
  const games = [{ chance: 0.5, score: 80 }, { chance: 1, score: 100 }];
  expect(expectedGain(500_000, [90, 60], games, [10_000, 9_000])).toBeCloseTo(82_138.89, 1);
});

test("the expected price change has no jump at an even chance, and skips a game without a projection", () => {
  const at = (chance: number) => expectedGain(500_000, [90, 60], [{ chance, score: 120 }, { chance: 1, score: 40 }],
    [10_000]);
  expect(Math.abs(at(0.5) - at(0.499999))).toBeLessThan(1);
  expect(expectedGain(500_000, [90], [{ chance: 1, score: 0 }], [10_000])).toBe(0);
});

test("edits: an average is his average with the new chances", () => {
  const p = player("a", ["MID"], 500_000, 0, { games: [{ chance: 0.2, score: 60 }, { chance: 1, score: 100 }] });
  const both = withEdit(p, { average: 100, chance: 1 }, [], [10_000]);
  expect(averageOf(both.games)).toBeCloseTo(100, 9);
  expect(both.games.map((g) => g!.score)).toEqual([75, 125]);
});

test("edits: a game without a projection takes an entered average, else stays out of it", () => {
  const p = player("a", ["MID"], 500_000, 0, { games: [{ chance: 0.5, score: 0 }, { chance: 0.5, score: 80 }] });
  expect(averageOf(p.games)).toBe(80);
  expect(withEdit(p, { average: 100 }, [], [10_000]).games)
    .toEqual([{ chance: 0.5, score: 100 }, { chance: 0.5, score: 100 }]);
  expect(withEdit(p, { chance: 1 }, [], [10_000]).games).toEqual([{ chance: 0.5, score: 0 }, { chance: 1, score: 80 }]);
});

test("edits: every round scales to the new average, a chance replaces ours, byes stay", () => {
  const p = player("a", ["MID"], 500_000, 0, { gain: 30_000,
    games: [{ chance: 0.5, score: 60 }, null, { chance: 0.5, score: 100 }] });
  expect(averageOf(p.games)).toBe(80);
  const up = withEdit(p, { average: 100 }, [], [10_000]);
  expect(averageOf(up.games)).toBeCloseTo(100);
  expect(up.games[1]).toBeNull();
  expect(up.gain).toBeGreaterThan(30_000);
  const surer = withEdit(p, { chance: 1 }, [], [10_000]);
  expect(surer.games.map((g) => g?.chance)).toEqual([1, undefined, 1]);
  expect(withEdit(p, undefined, [], [10_000])).toBe(p);
  expect(withEdit(p, { average: 80 }, [], [10_000]).gain).toBeCloseTo(30_000);
  expect(withEdit(p, { average: 100 }, [], []).gain).toBe(30_000);                 // price figures are off
});
