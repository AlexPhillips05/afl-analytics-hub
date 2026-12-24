import { describe, expect, test } from "vitest";

import type { FantasyPlayerRow } from "@/lib/api";
import { listLines } from "@/lib/list/ranks";
import { firstDir, nextSort, sortLines } from "@/lib/list/sort";
import type { ListEntry } from "@/lib/list/types";

const row = (id: string, avg: number | null, last: number | null, afl: number | null) =>
  ({ player_id: id, name: id, positions: ["MID"], expected_season_avg: avg, expected_games_remaining: 20,
     expected_season_total: (avg ?? 0) * 20, vorp: avg ?? 0, last_season_avg: last, adp: { afl, keeper: null } }) as unknown as FantasyPlayerRow;
const rows = [row("a", 90, 100, 3), row("b", 110, null, null), row("c", 100, 80, 1), row("d", 100, 120, 2)];
const entries: ListEntry[] = [{ kind: "player", id: "a", name: "a" }, { kind: "tier", key: "t" },
  { kind: "player", id: "b", name: "b" }, { kind: "player", id: "c", name: "c" }, { kind: "player", id: "d", name: "d" },
  { kind: "player", id: "gone", name: "gone" }];
const lines = listLines(entries, new Map(rows.map((r) => [r.player_id, r])));
const order = (s: ReturnType<typeof sortLines>) => s.map((l) => (l.kind === "player" ? l.entry.id : "|"));

describe("sortLines", () => {
  test("highest first; ties keep list order; tier breaks dropped; off-board players last", () => {
    expect(order(sortLines(lines, { key: "avg", dir: "desc" }, "afl"))).toEqual(["b", "c", "d", "a", "gone"]);
  });
  test("lowest first; players with no value still last", () => {
    expect(order(sortLines(lines, { key: "last", dir: "asc" }, "afl"))).toEqual(["c", "a", "d", "b", "gone"]);
  });
  test("ADP for the chosen platform, lowest (earliest) first", () => {
    expect(order(sortLines(lines, { key: "adp", dir: "asc" }, "afl"))).toEqual(["c", "d", "a", "b", "gone"]);
  });
});

describe("header clicks", () => {
  test("ADP starts lowest first, the rest highest first", () => {
    expect(firstDir("adp")).toBe("asc");
    expect(firstDir("vorp")).toBe("desc");
  });
  test("first click sorts, second reverses, third goes back to your order; another column starts fresh", () => {
    let s = nextSort(null, "avg");
    expect(s).toEqual({ key: "avg", dir: "desc" });
    s = nextSort(s, "avg");
    expect(s).toEqual({ key: "avg", dir: "asc" });
    expect(nextSort(s, "avg")).toBeNull();
    expect(nextSort(s, "adp")).toEqual({ key: "adp", dir: "asc" });
  });
});
