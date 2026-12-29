import { expect, test } from "vitest";

import { undo } from "@/lib/mock/engine";
import { pickLabel } from "@/lib/mock/order";
import { moveOptions, moveTo } from "@/lib/mock/pins";
import { review } from "@/lib/mock/results";
import { parseMock } from "@/lib/mock/storage";
import type { MockDraft } from "@/lib/mock/types";
import { mockView } from "@/lib/mock/view";

import { board, draftOf } from "./mock-fixtures";

// Six teams, the user first: his picks are numbers 1, 12 and 13. p8 is MID/FWD, p17 is MID/FWD, p26 is MID/FWD.
const others = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p9", "p10", "p11"];
const drafted = (...mine: string[]): MockDraft => ({ ...draftOf(), picks: [mine[0], ...others, ...mine.slice(1)] });
const teamOf = (d: MockDraft) => mockView(board(), d).team;
const slot = (d: MockDraft, id: string) => teamOf(d).slots.find((s) => s.playerId === id)?.group;

test("a player with two positions moves to the one chosen and stays there", () => {
  const d = drafted("p8", "p17");
  expect(slot(d, "p8")).toBe("MID");
  expect(moveOptions("p8", ["MID", "FWD"], teamOf(d))).toEqual(["FWD", "BENCH"]);     // no FLEX in this league
  const moved = moveTo(d, "p8", "FWD", teamOf(d));
  expect(slot(moved, "p8")).toBe("FWD");
  expect(slot(moved, "p17")).toBe("MID");
  expect(slot(moveTo(moved, "p8", "BENCH", teamOf(moved)), "p8")).toBe("BENCH");
});

test("moving into a full position sends one chosen player back to placing himself", () => {
  let d = drafted("p8", "p17", "p26");
  for (const id of ["p8", "p17", "p26"]) d = moveTo(d, id, "FWD", teamOf(d));        // the league starts two FWDs
  expect(slot(d, "p26")).toBe("FWD");
  expect([slot(d, "p8"), slot(d, "p17")].sort()).toEqual(["FWD", "MID"]);
});

test("undoing a pick forgets where he was to play", () => {
  const d = drafted("p8", "p17");
  const moved = moveTo(moveTo(d, "p8", "FWD", teamOf(d)), "p17", "FWD", teamOf(d));
  expect(undo(moved).pins).toEqual({ p8: "FWD" });
});

test("the results keep the chosen position when it costs nothing", () => {
  const d = drafted("p8", "p17"), points = new Map([["p8", 90], ["p17", 80]]);
  const starts = (x: MockDraft) => review(x, points).table.find((t) => t.team === 0)!.side.starters.find((s) => s.id === "p8")?.group;
  expect(starts(d)).toBe("MID");
  expect(starts(moveTo(d, "p8", "FWD", teamOf(d)))).toBe("FWD");
});

test("chosen slots are checked when a saved draft is read", () => {
  expect(parseMock({ ...draftOf(), pins: { p8: "FWD" } }, 2027)?.pins).toEqual({ p8: "FWD" });
  expect(parseMock({ ...draftOf(), pins: { p8: "WING" } }, 2027)).toBeNull();
  expect(parseMock({ ...draftOf(), pins: { ghost: "FWD" } }, 2027)).toBeNull();
});

test("pick numbers", () => {
  expect(pickLabel(6, 10)).toBe("1.7");
  expect(pickLabel(19, 10)).toBe("2.10");
});

test("the results show every team's player at his most valuable position", () => {
  const d = drafted("p8", "p17"), points = new Map([["p8", 90]]);
  const positions = new Map([["p8", ["FWD", "MID"]]]);
  expect(review(d, points, positions).table.find((t) => t.team === 0)!.side.starters.find((s) => s.id === "p8")?.group).toBe("FWD");
});
