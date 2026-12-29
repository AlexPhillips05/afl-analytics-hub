import { expect, test } from "vitest";

import { newDraft, orderOptions, startOrder } from "@/lib/mock/start";

import { board, row, setup } from "./mock-fixtures";

const adp = (afl: number | null) => ({ afl, keeper: null, slyder: null });

test("only platforms with a figure on the board are offered", () => {
  expect(orderOptions([row(1, ["MID"], { adp: adp(null) })]).map((o) => o.id)).toEqual(["market"]);
  expect(orderOptions([row(1, ["MID"], { adp: adp(3) })])).toEqual([
    { id: "market", label: "Market order" }, { id: "afl", label: "AFL Fantasy ADP" }]);
});

test("ADP order first, then everyone without one in market order", () => {
  const rows = [row(3, ["MID"]), row(1, ["MID"], { adp: adp(9.5) }), row(2, ["MID"]), row(4, ["MID"], { adp: adp(2) })];
  expect(startOrder(rows, "afl").map((p) => p.id)).toEqual(["p4", "p1", "p2", "p3"]);
  expect(startOrder(rows, "market").map((p) => p.id)).toEqual(["p1", "p2", "p3", "p4"]);
});

test("a new draft: the chosen seat, or a random one from the seed; a platform gone missing falls back", () => {
  const make = (position: number | "random", seed: number) => newDraft({
    season: 2027, rows: board().players, setup: setup({ position, order: "keeper" }), seed, now: new Date(0) });
  expect(make(4, 1).userTeam).toBe(3);
  expect(make(4, 1).order).toBe("market");
  const seats = Array.from({ length: 40 }, (_, s) => make("random", s).userTeam);
  expect(new Set(seats)).toEqual(new Set([0, 1, 2, 3, 4, 5]));
});
