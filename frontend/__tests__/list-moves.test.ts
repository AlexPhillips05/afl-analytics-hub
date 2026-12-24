import { describe, expect, test } from "vitest";

import { addTierAfter, moveById, moveToRank, normaliseTiers, removeEntry } from "@/lib/list/moves";
import { entryId, type ListEntry } from "@/lib/list/types";

const p = (id: string): ListEntry => ({ kind: "player", id, name: id });
const t = (key: string): ListEntry => ({ kind: "tier", key });
const ids = (e: ListEntry[]) => e.map(entryId);

describe("moveById", () => {
  test("moves down and up, the rest shifting by one", () => {
    expect(ids(moveById([p("a"), p("b"), p("c"), p("d")], "a", "c"))).toEqual(["b", "c", "a", "d"]);
    expect(ids(moveById([p("a"), p("b"), p("c"), p("d")], "d", "b"))).toEqual(["a", "d", "b", "c"]);
  });
  test("a filtered drag (MIDs a and d only) takes the overall slot of the row it lands on", () => {
    // visible: a, d; dropping d on a puts d where a was; hidden b, c keep their order, shifting one down.
    expect(ids(moveById([p("a"), p("b"), p("c"), p("d")], "d", "a"))).toEqual(["d", "a", "b", "c"]);
  });
  test("tier breaks move like players; unknown ids change nothing", () => {
    expect(ids(moveById([p("a"), t("x"), p("b")], "x", "b"))).toEqual(["a", "b", "x"]);
    const list = [p("a"), p("b")];
    expect(moveById(list, "a", "zz")).toBe(list);
  });
});

describe("moveToRank", () => {
  const onBoard = (id: string) => id !== "gone";
  const list = [p("a"), p("gone"), p("b"), t("x"), p("c"), p("d")];
  test("puts the player just before the player now at that rank, joining his tier", () => {
    expect(ids(moveToRank(list, "d", 3, onBoard))).toEqual(["a", "gone", "b", "x", "d", "c"]);
    expect(ids(moveToRank(list, "c", 1, onBoard))).toEqual(["c", "a", "gone", "b", "x", "d"]);
  });
  test("clamps below 1 and past the end (after the last on-board player)", () => {
    expect(ids(moveToRank(list, "b", 0, onBoard))).toEqual(["b", "a", "gone", "x", "c", "d"]);
    expect(ids(moveToRank(list, "a", 99, onBoard))).toEqual(["gone", "b", "x", "c", "d", "a"]);
  });
  test("typing a player's current rank changes nothing, even with an off-board player above him", () => {
    const gappy = [p("a"), p("gone"), p("b")];
    expect(moveToRank(gappy, "a", 1, onBoard)).toBe(gappy);
  });
  test("rank of an off-board player, or a NaN rank, changes nothing", () => {
    expect(moveToRank(list, "gone", 1, onBoard)).toBe(list);
    expect(moveToRank(list, "a", Number.NaN, onBoard)).toBe(list);
  });
});

describe("tiers", () => {
  test("addTierAfter inserts a break after the entry; removeEntry removes by id", () => {
    const list = addTierAfter([p("a"), p("b")], "a", "k1");
    expect(ids(list)).toEqual(["a", "k1", "b"]);
    expect(ids(removeEntry(list, "k1"))).toEqual(["a", "b"]);
  });
  test("normaliseTiers drops breaks at either end and doubled breaks", () => {
    expect(ids(normaliseTiers([t("x"), p("a"), t("y"), t("z"), p("b"), t("w")]))).toEqual(["a", "y", "b"]);
  });
});
