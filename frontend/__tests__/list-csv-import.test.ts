import { describe, expect, test } from "vitest";

import type { FantasyPlayerRow } from "@/lib/api";
import { importList } from "@/lib/list/csv-import";
import { listCsv } from "@/lib/list/csv";
import { listLines } from "@/lib/list/ranks";
import { entryId, type ListEntry } from "@/lib/list/types";

const row = (id: string, name: string, team: string) =>
  ({ player_id: id, name, team, positions: ["MID"], expected_season_avg: 100, expected_games_remaining: 20,
     expected_season_total: 2000, vorp: 10, last_season_avg: 90, adp: {} }) as unknown as FantasyPlayerRow;
const board = [row("a", "Marcus Bontempelli", "Footscray"), row("b", "Nick Daicos", "Collingwood"),
  row("c", "Josh Daicos", "Collingwood"), row("d", "Max Gawn", "Melbourne"), row("e", "Sam Smith", "Sydney"),
  row("f", "Sam Smith", "Carlton")];
const ids = (e: ListEntry[]) => e.map(entryId);

describe("importList", () => {
  test("round trip: the list's own export comes back with its order and tier breaks", () => {
    const entries: ListEntry[] = [{ kind: "player", id: "d", name: "Max Gawn" }, { kind: "player", id: "a", name: "x" },
      { kind: "tier", key: "t1" }, { kind: "player", id: "b", name: "x" }, { kind: "player", id: "c", name: "x" },
      { kind: "player", id: "e", name: "x" }, { kind: "player", id: "f", name: "x" }];
    const csv = listCsv(listLines(entries, new Map(board.map((r) => [r.player_id, r]))));
    const out = importList(csv, board);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.entries.map((e) => (e.kind === "tier" ? "|" : entryId(e)))).toEqual(["d", "a", "|", "b", "c", "e", "f"]);
    expect(out.matched).toBe(6);
    expect(out.skipped).toEqual([]);
  });

  test("any CSV with a player column: aliases, accents and case ignored, club splits shared names", () => {
    const csv = "Name,Club\nmax GAWN,Dees\nSam Smith,Swans\nNick Daicós,\n";
    const out = importList(csv, board);
    expect(out.ok && ids(out.entries)).toEqual(["d", "e", "b"]);
  });

  test("rows it can't place are skipped with a reason; repeats keep the first", () => {
    const csv = "player,team\nMax Gawn,Melbourne\nSam Smith,\nNobody Atall,Carlton\n,Carlton\nMax Gawn,Melbourne\n";
    const out = importList(csv, board);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(ids(out.entries)).toEqual(["d"]);
    expect(out.skipped).toEqual([
      { line: 3, player: "Sam Smith", reason: "2 players with this name: add their club" },
      { line: 4, player: "Nobody Atall", reason: "not on this season's board" },
      { line: 5, player: "", reason: "no player name" },
      { line: 6, player: "Max Gawn", reason: "already on row 2" },
    ]);
  });

  test("tier breaks only where the tier number goes up; none without a tier column", () => {
    const tiered = importList("player,tier\nMax Gawn,1\nNick Daicos,3\nJosh Daicos,3\nSam Smith,x\n", board);
    expect(tiered.ok && tiered.entries.map((e) => e.kind)).toEqual(["player", "tier", "player", "player"]);
    const plain = importList("player\nMax Gawn\nNick Daicos\n", board);
    expect(plain.ok && plain.entries.every((e) => e.kind === "player")).toBe(true);
  });

  test("errors: empty file, no player column, no players matched", () => {
    expect(importList("", board)).toEqual({ ok: false, error: "The file is empty." });
    expect(importList("rank,avg\n1,100\n", board)).toEqual({ ok: false, error: "The file needs a player (or name) column." });
    expect(importList("player\nNobody\n", board)).toEqual({ ok: false, error: "No players in the file match this season's board." });
  });
});
