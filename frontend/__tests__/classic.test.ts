import { expect, test } from "vitest";

import type { ClassicBoard, ClassicPlayer } from "@/lib/api";
import {
  classicCsv, classicExportHref, classicHref, classicRows, money, moneyChange, parseClassicParams, shownParams,
} from "@/lib/classic";

const player = (o: Partial<ClassicPlayer>): ClassicPlayer => ({
  player_id: "a", name: "A Player", team: "Footscray", positions: ["MID"], price: 500_000, last_change: null,
  priced_at: 47,
  avg: 60, value: 13, games: 20, breakeven: 48.6,
  ahead: [{ price: 540_400, change: 40_400, low: 500_000, high: 590_000 }], ...o,
});
const A = player({ owned: 34.2 });
const B = player({ player_id: "b", name: "Bea Two", positions: ["DEF", "FWD"], price: 900_000, value: 2, avg: null });
const C = player({ player_id: "c", name: "Cy Three", value: null, breakeven: null, ahead: [null] });

test("defaults: price, highest first, 200 rows; a missing figure is always last", () => {
  expect(parseClassicParams({})).toEqual({ sort: "price", dir: "desc", limit: 200 });
  expect(classicRows([C, B, A], parseClassicParams({}))[0].player_id).toBe("b");
  const p = parseClassicParams({ sort: "value" });
  expect(classicRows([C, B, A], p).map((x) => x.player_id)).toEqual(["a", "b", "c"]);
  expect(classicRows([C, B, A], parseClassicParams({ sort: "owned" }))[0].player_id).toBe("a");
  expect(classicRows([C, B, A], { ...p, dir: "asc" }).map((x) => x.player_id)).toEqual(["b", "a", "c"]);
});

test("position and search filter together; a dual position counts in both", () => {
  expect(classicRows([A, B, C], parseClassicParams({ pos: "FWD" })).map((x) => x.player_id)).toEqual(["b"]);
  expect(classicRows([A, B, C], parseClassicParams({ pos: "MID", q: "cy" })).map((x) => x.player_id)).toEqual(["c"]);
});

test("bad params fall back; the URL leaves defaults out and a new sort starts at the top", () => {
  expect(parseClassicParams({ sort: "status", dir: "up", pos: "FLEX", limit: "7" })).toEqual(parseClassicParams({}));
  const p = parseClassicParams({ limit: "400", pos: "DEF" });
  expect(classicHref(p, {})).toBe("/fantasy/classic/prices?pos=DEF&limit=400");
  expect(classicHref(p, { sort: "value" })).toBe("/fantasy/classic/prices?pos=DEF&sort=value");
  expect(classicHref(p, { sort: "player", dir: "asc" })).toBe("/fantasy/classic/prices?pos=DEF&sort=player&dir=asc");
});

test("sorting by a projected price's change", () => {
  const D = player({ player_id: "d", ahead: [{ price: 600_000, change: 100_000, low: 1, high: 2 }] });
  const rows = classicRows([A, C, D], parseClassicParams({ sort: "ahead0" }));
  expect(rows.map((x) => x.player_id)).toEqual(["d", "a", "c"]);
});

test("money reads in thousands, changes signed", () => {
  expect(money(1_112_000)).toBe("$1.112m");
  expect(money(540_400)).toBe("$540k");
  expect(money(999_700)).toBe("$1.000m");
  expect([moneyChange(40_400), moneyChange(-12_000), moneyChange(300)]).toEqual(["▲ $40k", "▼ $12k", "–"]);
});

test("the CSV has the rows given, the club's public name, and who owns him", () => {
  const board = { season: 2027, round: -1, ahead: [3] } as ClassicBoard;
  const [head, first, , last] = classicCsv(board, [A, B, C]).split("\r\n");
  expect(head).toBe(
    "player,team,positions,price,priced_at,avg,value,games,breakeven,last_change,owned,price_r3,change_r3,low_r3,high_r3");
  expect(first).toBe("A Player,Western Bulldogs,MID,500000,47.0,60.0,13.0,20.0,49,,34.2,540000,40000,500000,590000");
  expect(last).toBe("Cy Three,Western Bulldogs,MID,500000,47.0,60.0,,20.0,,,,,,,");
});

test("a sort whose column nobody has a figure for falls back to price, highest first", () => {
  const bare = (id: string, price: number) =>
    player({ player_id: id, name: id, price, priced_at: null, value: null, breakeven: null });
  const rows = [bare("low", 300_000), bare("high", 900_000)];
  expect(shownParams(rows, parseClassicParams({ sort: "value" }))).toMatchObject({ sort: "price", dir: "desc" });
  expect(classicRows(rows, parseClassicParams({ sort: "value" })).map((x) => x.player_id)).toEqual(["high", "low"]);
  const byBreakeven = classicRows(rows, parseClassicParams({ sort: "be", dir: "asc" }));
  expect(byBreakeven.map((x) => x.player_id)).toEqual(["high", "low"]);
  expect(shownParams([A, B], parseClassicParams({ sort: "value" }))).toMatchObject({ sort: "value", dir: "desc" });
});

test("the export and Show more keep the position, search and sort", () => {
  const p = parseClassicParams({ pos: "DEF", q: "cy", sort: "be", dir: "asc", limit: "400" });
  expect(classicExportHref(p)).toBe("/fantasy/classic/prices/export?pos=DEF&q=cy&sort=be&dir=asc");
  expect(classicHref(p, { limit: 600 })).toBe("/fantasy/classic/prices?pos=DEF&q=cy&sort=be&dir=asc&limit=600");
});
