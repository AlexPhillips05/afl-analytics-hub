import { describe, expect, test } from "vitest";

import type { FantasyPlayerRow } from "@/lib/api";
import { mergeWithBoard } from "@/lib/list/merge";
import { LIST_SOURCES, seedEntries, SOURCE_LABELS, sourceAvailable } from "@/lib/list/seed";
import { entryId, type ListEntry } from "@/lib/list/types";

const row = (id: string, avg: number | null, vorp: number, last: number | null, afl: number | null = null) => ({
  player_id: id, name: `N ${id}`, positions: ["MID"], expected_season_avg: avg, vorp, last_season_avg: last,
  adp: { afl, keeper: null },
}) as FantasyPlayerRow;
const rows = [row("a", 90, 5, null, 3), row("b", 110, 1, 100), row("c", null, 9, 80, 1), row("d", 100, 9, 120)];

describe("seedEntries", () => {
  test("model average, high first, no value last (board order kept among them)", () => {
    expect(seedEntries(rows, "avg").map(entryId)).toEqual(["b", "d", "a", "c"]);
  });
  test("VORP ties keep model-average order", () => {
    expect(seedEntries(rows, "vorp").map(entryId)).toEqual(["d", "c", "a", "b"]);
  });
  test("last season: players without one go last, in model-average order", () => {
    expect(seedEntries(rows, "last").map(entryId)).toEqual(["d", "b", "c", "a"]);
  });
  test("ADP: lowest first, unlisted after in model-average order; entries carry names", () => {
    const out = seedEntries(rows, "adp:afl");
    expect(out.map(entryId)).toEqual(["c", "a", "b", "d"]);
    expect(out[0]).toEqual({ kind: "player", id: "c", name: "N c" });
  });
  test("market rank: first pick first; offered only when the board carries it", () => {
    const ranked = rows.map((r, i) => ({ ...r, market_rank: [3, 1, 4, 2][i] }));
    expect(seedEntries(ranked, "market").map(entryId)).toEqual(["b", "d", "a", "c"]);
    expect([sourceAvailable(ranked, "market"), sourceAvailable(rows, "market")]).toEqual([true, false]);
  });
  test("sourceAvailable: ADP only once a platform has any value", () => {
    expect(sourceAvailable(rows, "adp:afl")).toBe(true);
    expect(sourceAvailable(rows, "adp:keeper")).toBe(false);
    expect(sourceAvailable(rows, "avg")).toBe(true);
  });
});

describe("SOURCE_LABELS", () => {
  test("labels the model, last season and ADP sources", () => {
    expect(SOURCE_LABELS.avg(2026)).toBe("Model average");
    expect(SOURCE_LABELS.vorp(2026)).toBe("Model VORP");
    expect(SOURCE_LABELS.last(2026)).toBe("2026 average");
    expect(SOURCE_LABELS["adp:afl"](2026)).toBe("ADP: AFL Fantasy");
    expect(SOURCE_LABELS["adp:keeper"](2026)).toBe("ADP: Keeper Fantasy");
  });
  test("every list source has a label", () => {
    for (const source of LIST_SOURCES) expect(SOURCE_LABELS[source](2026)).toEqual(expect.any(String));
  });
});

describe("mergeWithBoard", () => {
  test("appends board players missing from the list (model-average order), keeps departed, refreshes names", () => {
    const list: ListEntry[] = [{ kind: "player", id: "a", name: "old" }, { kind: "tier", key: "k" },
      { kind: "player", id: "gone", name: "Gone Player" }];
    const { entries, added } = mergeWithBoard(list, rows);
    expect(entries.map(entryId)).toEqual(["a", "k", "gone", "b", "d", "c"]);
    expect(added).toEqual(["b", "d", "c"]);
    expect(entries[0]).toEqual({ kind: "player", id: "a", name: "N a" });
    expect(entries[2]).toEqual({ kind: "player", id: "gone", name: "Gone Player" });
  });
});
