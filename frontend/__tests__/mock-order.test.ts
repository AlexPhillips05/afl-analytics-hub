import { expect, test } from "vitest";

import { pickAt, pickLabel, roundOf, teamAt, teamPicks } from "@/lib/mock/order";

test("snake order turns round at each end", () => {
  expect(Array.from({ length: 9 }, (_, i) => teamAt(i, 3))).toEqual([0, 1, 2, 2, 1, 0, 0, 1, 2]);
  expect(roundOf(5, 3)).toBe(1);
});

test("pickAt is teamAt the other way round", () => {
  for (let pick = 0; pick < 60; pick++) expect(pickAt(roundOf(pick, 10), teamAt(pick, 10), 10)).toBe(pick);
});

test("a team's picks, in order", () => {
  expect(teamPicks(["a", "b", "c", "d", "e"], 0, 2)).toEqual(["a", "d", "e"]);
});

test("a pick's label is its place in its round, or in the whole draft", () => {
  expect(pickLabel(17, 10)).toBe("2.8");
  expect(pickLabel(0, 10)).toBe("1.1");
  expect(pickLabel(17, 10, "overall")).toBe("#18");
});
