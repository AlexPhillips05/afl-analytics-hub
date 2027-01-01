import { describe, expect, test } from "vitest";

import type { FantasyPlayerRow } from "@/lib/api";
import { parseCsv } from "@/lib/draft/csv";
import { listCsv, listFileName } from "@/lib/list/csv";
import { listLines } from "@/lib/list/ranks";

const r = {
  player_id: "a", name: "Marcus Bontempelli", team: "Footscray", positions: ["MID", "FWD"], expected_season_avg: 108.34,
  expected_games_remaining: 21.6, expected_season_total: 2340.2, vorp: 12.06, last_season_avg: 104.9,
  adp: { afl: 4.5, keeper: null },
} as FantasyPlayerRow;

describe("listCsv", () => {
  test("header, rounded numbers, Western Bulldogs, positions and pos ranks with /, off-board rows blank", () => {
    const lines = listLines([{ kind: "player", id: "a", name: "x", mark: "hot" }, { kind: "tier", key: "t" },
      { kind: "player", id: "gone", name: "Gone Guy" }], new Map([["a", r]]));
    const [head, a, gone] = parseCsv(listCsv(lines));
    expect(head).toEqual(["rank", "player", "team", "positions", "pos_rank", "tier", "avg", "games", "total", "vorp",
      "last_avg", "adp_afl", "adp_keeper", "adp_slyder", "mark"]);
    expect(a).toEqual(["1", "Marcus Bontempelli", "Western Bulldogs", "MID/FWD", "MID 1/FWD 1", "1", "108.3", "21.6",
      "2340", "12.1", "104.9", "4.5", "", "", "hot"]);
    expect(gone).toEqual(["", "Gone Guy", "", "", "", "2", "", "", "", "", "", "", "", "", ""]);
  });
  test("file name", () => {
    expect(listFileName(2027)).toBe("behind-the-posts-pre-draft-list-2027.csv");
  });
});
