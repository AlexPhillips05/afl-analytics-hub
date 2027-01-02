import { expect, test } from "vitest";

import { judge, nameOf, NAIVE, PLAIN, STRATEGIES, type Result } from "../checks/squad-judge";

const SEASONS = [2022, 2023, 2024, 2025, 2026];
/** Every strategy scores 40,000 each season, but for those in `over`. */
const results = (over: Record<string, number | ((season: number) => number)>): Result[] =>
  SEASONS.flatMap((season) => STRATEGIES.map((strategy) => {
    const o = over[strategy] ?? 40_000;
    return { season, strategy, points: typeof o === "function" ? o(season) : o };
  }));

test("nine strategies: two baselines, points alone, and three money values at two elite shares", () => {
  expect(STRATEGIES).toEqual(
    ["naive", "plain", "m0", "m0.5-e0.25", "m0.5-e1", "m1-e0.25", "m1-e1", "m2-e0.25", "m2-e1"]);
});

test("the defaults stay when nothing is at least 1% better", () => {
  const v = judge(results({ [NAIVE]: 39_000, [nameOf(2, 0.25)]: 40_300, [nameOf(1, 1)]: 40_300 }));
  expect([v.money, v.elite, v.passed]).toEqual([1, 0.25, true]);
});

test("a clearly better money value or elite share replaces the default", () => {
  const v = judge(results({ [nameOf(2, 0.25)]: 40_500, [nameOf(2, 1)]: 41_000 }));
  expect([v.money, v.elite]).toEqual([2, 1]);
});

test("one season can't choose: the others disagree, so the default stays", () => {
  const v = judge(results({ [nameOf(2, 0.25)]: (s) => (s === 2022 ? 60_000 : 39_900) }));
  expect(v.money).toBe(1);
  // 2022's own luck isn't seen when 2022 is judged.
  expect(v.seasons[0]).toMatchObject({ season: 2022, chosen: nameOf(1, 0.25), ours: 40_000 });
  expect(v.seasons[1].chosen).toBe(nameOf(2, 0.25));
});

test("it fails when last season's averages do as well", () => {
  expect(judge(results({})).passed).toBe(false);
});

test("the settings to use must beat them too, not only the best setting", () => {
  const v = judge(results({ [NAIVE]: 40_100, [PLAIN]: 40_100, [nameOf(2, 1)]: 40_300 }));
  expect([v.money, v.elite, v.seasons[0].ours]).toEqual([1, 0.25, 40_300]);
  expect([v.passed, v.beatsPlain]).toEqual([false, false]);
});

test("the second baseline is never a setting, and is reported beside the first", () => {
  const v = judge(results({ [NAIVE]: 39_000, [PLAIN]: 50_000 }));
  expect([v.money, v.elite, v.passed, v.beatsPlain]).toEqual([1, 0.25, true, false]);
  expect(v.seasons[0]).toMatchObject({ chosen: nameOf(1, 0.25), naive: 39_000, plain: 50_000 });
  expect(judge(results({ [PLAIN]: 39_000 })).beatsPlain).toBe(true);
});
