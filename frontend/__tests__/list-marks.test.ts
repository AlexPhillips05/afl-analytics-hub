import { describe, expect, test } from "vitest";

import { importList } from "@/lib/list/csv-import";
import { marksOf, toggleMark, withMarks } from "@/lib/list/marks";
import { listReducer, initialListState } from "@/lib/list/state";
import { parseList } from "@/lib/list/storage";
import type { ListEntry } from "@/lib/list/types";

const a: ListEntry = { kind: "player", id: "a", name: "A" };
const b: ListEntry = { kind: "player", id: "b", name: "B", mark: "cold" };
const board = [{ player_id: "a", name: "A", team: "Sydney" }, { player_id: "b", name: "B", team: "Sydney" }];

describe("marks", () => {
  test("toggle sets, switches and clears, touching only that player", () => {
    const hot = toggleMark([a, b], "a", "hot");
    expect(hot).toEqual([{ ...a, mark: "hot" }, b]);
    expect(hot[1]).toBe(b);
    expect(toggleMark(hot, "a", "cold")[0]).toEqual({ ...a, mark: "cold" });
    expect(toggleMark(hot, "a", "hot")[0]).toEqual(a);
  });
  test("a new order takes the old one's marks", () => {
    expect(withMarks([{ kind: "player", id: "b", name: "B" }, a], marksOf([a, b]))).toEqual([b, a]);
  });
  test("marking keeps the New tags; moving a player clears them as before", () => {
    const state = { ...initialListState(), entries: [a, b], added: ["b"] };
    expect(listReducer(state, { type: "mark", id: "a", mark: "hot" }).added).toEqual(["b"]);
    expect(listReducer(state, { type: "move", activeId: "a", overId: "b" }).added).toEqual([]);
  });
  test("a saved list with a mark it doesn't know loses the mark, not the list", () => {
    const list = { version: 1, season: 2027, source: "avg", updatedAt: "x", entries: [{ ...a, mark: "tepid" }, b] };
    expect(parseList(list, 2027)?.entries).toEqual([a, b]);
  });
  test("import reads hot and cold, ignores anything else, and says whether the file has marks", () => {
    const out = importList("player,mark\nA,HOT\nB,maybe\n", board);
    expect(out.ok && [out.hasMarks, out.entries]).toEqual([true, [{ ...a, mark: "hot" }, { kind: "player", id: "b", name: "B" }]]);
    const plain = importList("player\nA\n", board);
    expect(plain.ok && plain.hasMarks).toBe(false);
  });
});
