import { describe, expect, test } from "vitest";

import type { FantasyPlayerRow } from "@/lib/api";
import { listGroups, listLines, orderedPlayers } from "@/lib/list/ranks";
import type { ListEntry } from "@/lib/list/types";

const row = (id: string, positions: string[]) => ({ player_id: id, name: id, team: "Sydney", positions }) as FantasyPlayerRow;
const p = (id: string): ListEntry => ({ kind: "player", id, name: id });
const t = (key: string): ListEntry => ({ kind: "tier", key });
const rowOf = new Map([row("a", ["MID"]), row("b", ["DEF", "MID"]), row("c", ["DEF"]), row("d", ["FWD"])]
  .map((r) => [r.player_id, r]));

describe("listLines", () => {
  test("ranks on-board players, position ranks per position (DPP gets both), tiers numbered from 1", () => {
    const lines = listLines([p("a"), p("gone"), t("t1"), p("b"), p("c")], rowOf);
    expect(lines.map((l) => (l.kind === "tier" ? `T${l.tier}` : `${l.entry.id}:${l.rank}:${l.tier}`)))
      .toEqual(["a:1:1", "gone:null:1", "T2", "b:2:2", "c:3:2"]);
    const b = lines[3];
    expect(b.kind === "player" && b.posRanks).toEqual([{ position: "DEF", rank: 1 }, { position: "MID", rank: 2 }]);
    const gone = lines[1];
    expect(gone.kind === "player" && gone.row).toBeNull();
    expect(gone.kind === "player" && gone.posRanks).toEqual([]);
  });
});

describe("orderedPlayers and listGroups", () => {
  test("orderedPlayers: on-board rows in list order", () => {
    expect(orderedPlayers([p("c"), t("x"), p("gone"), p("a")], rowOf).map((r) => r.player_id)).toEqual(["c", "a"]);
  });
  test("listGroups: one group per tier, labelled Tier N, empty tiers dropped, start = rows before it", () => {
    const groups = listGroups([p("a"), t("x"), t("y"), p("b"), p("gone"), t("z"), p("c")], rowOf);
    expect(groups.map((g) => [g.label, g.rows.map((r) => r.player_id), g.start]))
      .toEqual([["Tier 1", ["a"], 0], ["Tier 3", ["b"], 1], ["Tier 4", ["c"], 2]]);
  });
});
