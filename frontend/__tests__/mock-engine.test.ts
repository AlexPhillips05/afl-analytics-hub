import { expect, test } from "vitest";

import { leagueFrom } from "@/lib/draft/pool";
import { shapeOf, matched } from "@/lib/mock/choose";
import { autoPick, canUndo, computerPick, engineFor, isUsersPick, pick, skipToUser, undo } from "@/lib/mock/engine";
import { teamPicks } from "@/lib/mock/order";
import { isFinished, type MockDraft, totalPicks } from "@/lib/mock/types";

import { draftOf } from "./mock-fixtures";

function playOut(d: MockDraft): MockDraft {
  const e = engineFor(d);
  let now = d;
  while (!isFinished(now)) now = isUsersPick(now) ? autoPick(now, e) : computerPick(now, e);
  return now;
}

test("a full draft uses every pick once and leaves every team a sensible side", () => {
  const done = playOut(draftOf());
  expect(new Set(done.picks).size).toBe(totalPicks(done.league));
  const shape = shapeOf(leagueFrom(done.league)), players = new Map(done.market.map((p) => [p.id, p.positions]));
  for (let t = 0; t < 6; t++) {
    const side = teamPicks(done.picks, t, 6).map((id) => players.get(id)!);
    expect(shape.sides.some((s) => matched(side, s) === side.length)).toBe(true);
  }
});

test("the same seed drafts the same way; another doesn't", () => {
  expect(playOut(draftOf({}, 1)).picks).toEqual(playOut(draftOf({}, 1)).picks);
  expect(playOut(draftOf({}, 1)).picks).not.toEqual(playOut(draftOf({}, 2)).picks);
});

test("skip stops at the user's pick; the computer never picks for them", () => {
  const d = draftOf({ position: 4 }), e = engineFor(d), now = skipToUser(d, e);
  expect(now.picks).toHaveLength(3);
  expect(isUsersPick(now)).toBe(true);
  expect(computerPick(now, e)).toBe(now);
});

test("a pick leaves the queue; a player already gone can't be picked", () => {
  const d = { ...draftOf(), queue: ["p3", "p9"] }, next = pick(d, "p3");
  expect(next.picks).toEqual(["p3"]);
  expect(next.queue).toEqual(["p9"]);
  expect(pick(next, "p3")).toBe(next);
  expect(pick(next, "nobody")).toBe(next);
});

test("time running out takes the queue's first player, else the best in market order", () => {
  const d = draftOf(), e = engineFor(d);
  expect(autoPick(d, e).picks).toEqual(["p1"]);
  expect(autoPick({ ...d, queue: ["p20", "p4"] }, e).picks).toEqual(["p20"]);
});

test("undo goes back to the user's latest pick, and the same pick leads to the same draft", () => {
  const d = draftOf({ position: 2 }), e = engineFor(d);
  expect(canUndo(d)).toBe(false);
  expect(canUndo(skipToUser(d, e))).toBe(false);
  const before = skipToUser(d, e), after = skipToUser(pick(before, "p12"), e);
  expect(undo(after).picks).toEqual(before.picks);
  expect(skipToUser(pick(undo(after), "p12"), e)).toEqual(after);
});
