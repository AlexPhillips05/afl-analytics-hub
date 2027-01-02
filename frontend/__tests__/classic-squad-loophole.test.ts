import { expect, test } from "vitest";

import { above, loophole, type Runner } from "@/lib/classic-squad/loophole";
import type { Slot } from "@/lib/classic-squad/types";

const HOUR = 3_600_000;
const man = (id: string, slot: Slot, score: number, start: number | null, over: Partial<Runner> = {}): Runner =>
  ({ id, slot, positions: slot === "UTIL" ? ["DEF"] : [slot], chance: start === null ? 0 : 1, score, start,
    out: start === null, ...over });
const men = [man("early", "MID", 110, 0), man("late", "FWD", 108, 48 * HOUR), man("ruck", "RUC", 80, 24 * HOUR),
  man("def", "DEF", 70, 24 * HOUR), man("idle", "DEF", 0, null)];

test("the early star as vice-captain, the late one as captain, and the line to beat", () => {
  expect(loophole(men)).toEqual({ vice: "early", captain: "late", spare: "idle", line: 108,
    extra: expect.closeTo(8.6, 1) });
});

test("nobody idle: says so", () => { expect(loophole(men.slice(0, 4))).toBe("nobody"); });

test("the vice-captain's game must be over before the captain's starts", () => {
  expect(loophole(men.map((m) => (m.start === null ? m : { ...m, start: 0 })))).toBeNull();
});

test("the one who isn't playing must not be locked before it is decided", () => {
  const left = men.map((m) => (m.id === "idle" ? { ...m, start: 1 * HOUR } : m));          // left out of an early game
  expect(loophole(left)).toBeNull();
});

test("his line may be short: the place is empty whether he is captain or not", () => {
  expect(loophole(men.filter((m) => m.id !== "def"))).toMatchObject({ spare: "idle" });
});

test("the utility can't be the spare captain, but he isn't playing either", () => {
  expect(loophole([...men.slice(0, 4), man("util", "UTIL", 0, null)])).toBeNull();
});

test("the mean of a score over a line", () => {
  expect(above(100, 100)).toBeCloseTo(24 * 0.39894, 3);
  expect(above(200, 100)).toBeCloseTo(100, 1);
});
