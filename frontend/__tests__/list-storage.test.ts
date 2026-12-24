import { describe, expect, test } from "vitest";

import { listKey, parseList, readList, writeList } from "@/lib/list/storage";
import type { PreDraftList } from "@/lib/list/types";

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};
const list: PreDraftList = { version: 1, season: 2027, source: "avg", updatedAt: "2027-01-01T00:00:00.000Z",
  entries: [{ kind: "player", id: "p1", name: "A" }, { kind: "tier", key: "t1" }, { kind: "player", id: "p2", name: "B" }] };

describe("list storage", () => {
  test("round trip under btp-fantasy-list-<season>", () => {
    const store = memory();
    expect(writeList(2027, list, store)).toBe(true);
    expect(store.getItem(listKey(2027))).not.toBeNull();
    expect(readList(2027, store)).toEqual({ list, notice: "none" });
  });
  test("nothing saved: no list, no notice; no storage: unavailable", () => {
    expect(readList(2027, memory())).toEqual({ list: null, notice: "none" });
    expect(readList(2027, null)).toEqual({ list: null, notice: "unavailable" });
  });
  test("valid JSON that fails validation (version 2) reads as reset", () => {
    const store = memory();
    store.setItem(listKey(2027), JSON.stringify({ ...list, version: 2 }));
    expect(readList(2027, store)).toEqual({ list: null, notice: "reset" });
  });
  test("bad JSON, unknown version, wrong season, bad entries or duplicate players: reset", () => {
    const store = memory();
    store.setItem(listKey(2027), "{");
    expect(readList(2027, store)).toEqual({ list: null, notice: "reset" });
    for (const bad of [{ ...list, version: 2 }, { ...list, season: 2026 }, { ...list, source: "adp:espn" },
      { ...list, entries: [{ kind: "player", id: 3 }] }, { ...list, entries: [list.entries[0], list.entries[0]] }]) {
      expect(parseList(bad, 2027)).toBeNull();
    }
  });
});
