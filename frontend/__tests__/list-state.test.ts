import { describe, expect, test } from "vitest";

import type { FantasyPlayerRow } from "@/lib/api";
import { initialListState, listReducer, UNDO_LIMIT } from "@/lib/list/state";
import { entryId } from "@/lib/list/types";

const row = (id: string, avg: number) =>
  ({ player_id: id, name: id, positions: ["MID"], expected_season_avg: avg, vorp: avg, adp: {} }) as FantasyPlayerRow;
const rows = [row("a", 100), row("b", 90), row("c", 80)];
const ids = (s: { entries: { kind: string }[] }) => s.entries.map((e) => entryId(e as never));
const loaded = listReducer(initialListState(), { type: "load", list: null, rows });

describe("listReducer", () => {
  test("load with no saved list seeds model average and stays unsaved", () => {
    expect(ids(loaded)).toEqual(["a", "b", "c"]);
    expect(loaded.saved).toBe(false);
  });
  test("a change saves, clears the New flags and can be undone", () => {
    const withNew = { ...loaded, added: ["c"] };
    const moved = listReducer(withNew, { type: "move", activeId: "c", overId: "a" });
    expect(ids(moved)).toEqual(["c", "a", "b"]);
    expect(moved.saved).toBe(true);
    expect(moved.added).toEqual([]);
    expect(ids(listReducer(moved, { type: "undo" }))).toEqual(["a", "b", "c"]);
  });
  test("a move that changes nothing isn't a change", () => {
    expect(listReducer(loaded, { type: "move", activeId: "a", overId: "a" })).toBe(loaded);
  });
  test("tier add/remove normalise; rank typing; remove; reseed records its source", () => {
    let s = listReducer(loaded, { type: "addTier", afterId: "a", key: "t1" });
    expect(ids(s)).toEqual(["a", "t1", "b", "c"]);
    s = listReducer(s, { type: "toRank", playerId: "c", rank: 1, onBoard: () => true });
    expect(ids(s)).toEqual(["c", "a", "t1", "b"]);
    s = listReducer(s, { type: "remove", id: "b" });
    expect(ids(s)).toEqual(["c", "a"]);                                 // trailing break dropped
    s = listReducer(s, { type: "reseed", source: "vorp", rows });
    expect(s.source).toBe("vorp");
    expect(ids(s)).toEqual(["a", "b", "c"]);
  });
  test("undo after a reseed restores the previous entries and source", () => {
    const moved = listReducer(loaded, { type: "move", activeId: "c", overId: "a" });
    expect(ids(moved)).toEqual(["c", "a", "b"]);
    const reseeded = listReducer(moved, { type: "reseed", source: "vorp", rows });
    expect(reseeded.source).toBe("vorp");
    expect(ids(reseeded)).toEqual(["a", "b", "c"]);
    const undone = listReducer(reseeded, { type: "undo" });
    expect(ids(undone)).toEqual(["c", "a", "b"]);
    expect(undone.source).toBe("avg");
  });
  test("undo keeps at most UNDO_LIMIT steps", () => {
    let s = loaded;
    // Moving a onto c changes the order every time (a,b,c -> b,c,a -> b,a,c -> ...).
    for (let i = 0; i < UNDO_LIMIT + 5; i++) s = listReducer(s, { type: "move", activeId: "a", overId: "c" });
    expect(s.past.length).toBe(UNDO_LIMIT);
  });
});

describe("listReducer import", () => {
  test("replaces the list, appends board players the file lacked as New, and can be undone", () => {
    const s = listReducer(loaded, { type: "import", entries: [{ kind: "player", id: "c", name: "c" },
      { kind: "tier", key: "t" }, { kind: "player", id: "a", name: "a" }], rows });
    expect(ids(s)).toEqual(["c", "t", "a", "b"]);
    expect(s.added).toEqual(["b"]);
    expect(s.saved).toBe(true);
    expect(ids(listReducer(s, { type: "undo" }))).toEqual(["a", "b", "c"]);
  });
});
