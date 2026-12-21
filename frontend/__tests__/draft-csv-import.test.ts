import { describe, expect, test } from "vitest";

import { parseCsv, toCsv } from "@/lib/draft/csv";
import { importRankings, normaliseName, resolveImport, teamKey } from "@/lib/draft/csv-import";

const players = [
  { player_id: "p1", name: "Nicholas Martin", team: "Essendon" },
  { player_id: "p2", name: "Max King", team: "St Kilda" },
  { player_id: "p3", name: "Max King", team: "Sydney" },
  { player_id: "p4", name: "Callum Mills", team: "Sydney" },
  { player_id: "p5", name: "Jamarra Ugle-Hagan", team: "Gold Coast" },
  { player_id: "p6", name: "Tom De Koning", team: "St Kilda" },
  { player_id: "p7", name: "Marcus Bontempelli", team: "Footscray" },
];

const ok = (text: string, remaining = 24) => {
  const r = importRankings(text, "mine.csv", players, remaining);
  if (!r.ok) throw new Error(r.error);
  return r.report;
};

describe("parseCsv / toCsv", () => {
  test("quotes, embedded commas and quotes, CRLF, a BOM and blank lines", () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, y","say ""hi"""\r\n\r\n3,4')).toEqual([["a", "b"], ["x, y", 'say "hi"'], ["3", "4"]]);
  });
  test("round trip", () => {
    const rows = [["player", "avg"], ["De Koning, Tom", 101.5], ['A "B"', 2]];
    expect(parseCsv(toCsv(rows))).toEqual(rows.map((r) => r.map(String)));
  });
});

test("normaliseName and teamKey", () => {
  expect(normaliseName("  Jamarra UGLE-HAGAN ")).toBe("jamarra ugle hagan");
  expect(normaliseName("Zak O'Brien")).toBe("zak obrien");
  expect(normaliseName("Ćorović")).toBe("corovic");
  expect(teamKey("Western Bulldogs")).toBe("Footscray");
  expect(teamKey("dogs")).toBe("Footscray");
  expect(teamKey("WB")).toBe("Footscray");
  expect(teamKey("GWS Giants")).toBe("GWS");
  expect(teamKey("Saints")).toBe("St Kilda");
  expect(teamKey("Martians")).toBeNull();
});

describe("importRankings", () => {
  test("header aliases, case-insensitive; extra columns ignored; names matched after normalising", () => {
    const r = ok("Name,Average,Club,Notes\njamarra ugle hagan,88.5,Suns,x\nMarcus Bontempelli,115,Bulldogs,");
    expect(r.rows).toEqual({ p5: { avg: 88.5 }, p7: { avg: 115 } });
    expect(r.matched).toBe(2);
  });

  test("games column is optional per row", () => {
    expect(ok("player,avg,games\nCallum Mills,95,18\nTom De Koning,90,").rows).toEqual({ p4: { avg: 95, games: 18 }, p6: { avg: 90 } });
  });

  test("same name: team settles it; without team it's ambiguous with both options", () => {
    expect(ok("player,team,avg\nMax King,Swans,80").rows).toEqual({ p3: { avg: 80 } });
    const r = ok("player,avg\nMax King,80");
    expect(r.needsLook).toEqual([{
      line: 2, player: "Max King", team: null, avg: 80, kind: "ambiguous",
      options: [{ player_id: "p2", name: "Max King", team: "St Kilda" }, { player_id: "p3", name: "Max King", team: "Sydney" }],
    }]);
  });

  test("unmatched: suggestions by surname and spelling", () => {
    const r = ok("player,avg\nNic Martin,99\nCallum Mils,95\nNobody Atall,50");
    expect(r.needsLook.map((n) => [n.player, n.options[0]?.player_id])).toEqual([
      ["Nic Martin", "p1"], ["Callum Mils", "p4"], ["Nobody Atall", undefined],
    ]);
  });

  test("bad rows are skipped with a reason and don't block the rest", () => {
    const r = ok("player,avg,games\nCallum Mills,lots,\nTom De Koning,-5,\nMax King,80,99\n,90,\nMarcus Bontempelli,110,", 20);
    expect(r.skipped.map((s) => [s.line, s.reason])).toEqual([
      [2, "avg isn't a number"], [3, "avg is negative"], [4, "games is more than the 20 rounds left"], [5, "no player name"],
    ]);
    expect(r.rows).toEqual({ p7: { avg: 110 } });
  });

  test("non-finite numbers are skipped (they would not survive JSON)", () => {
    const r = ok("player,avg,games\nCallum Mills,Infinity,\nTom De Koning,1e999,\nMax King,80,1e999\nMarcus Bontempelli,110,");
    expect(r.skipped.map((s) => [s.line, s.reason])).toEqual([
      [2, "avg isn't a number"], [3, "avg isn't a number"], [4, "games isn't a number"],
    ]);
    expect(r.rows).toEqual({ p7: { avg: 110 } });
  });

  test("a player twice: the later row wins and the earlier is listed", () => {
    const r = ok("player,avg\nCallum Mills,90\nCallum Mills,95");
    expect(r.rows).toEqual({ p4: { avg: 95 } });
    expect(r.skipped).toEqual([{ line: 2, text: "Callum Mills,90", reason: "Callum Mills appears again on row 3" }]);
  });

  test("missing required columns or an empty file is an error", () => {
    expect(importRankings("player,score\nA,1", "x.csv", players, 24)).toEqual({ ok: false, error: "The file needs an avg (or average) column." });
    expect(importRankings("name\nA", "x.csv", players, 24)).toEqual({ ok: false, error: "The file needs an avg (or average) column." });
    expect(importRankings("avg\n1", "x.csv", players, 24)).toEqual({ ok: false, error: "The file needs a player (or name) column." });
    expect(importRankings("", "x.csv", players, 24)).toEqual({ ok: false, error: "The file is empty." });
  });
});

test("resolveImport applies the chosen players and skips the rest", () => {
  const report = ok("player,avg\nMax King,80\nNic Martin,99\nNobody Atall,50\nCallum Mills,95");
  const result = resolveImport(report, { 2: "p3", 3: "p1", 4: null }, new Date("2026-12-19T10:00:00Z"));
  expect(result).toEqual({
    fileName: "mine.csv", importedAt: "2026-12-19T10:00:00.000Z",
    rows: { p4: { avg: 95 }, p3: { avg: 80 }, p1: { avg: 99 } },
  });
});
