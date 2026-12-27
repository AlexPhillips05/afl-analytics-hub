import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { DvpTable } from "@/components/dvp-table";
import type { DvpBoard, DvpFigures } from "@/lib/api";
import { band, formatFigure, sortClubs } from "@/lib/dvp";
import { parseRolesParams, rolesHref } from "@/lib/roles";

const f = (avg: number | null, diff: number | null): DvpFigures => ({ avg, diff, scores: avg === null ? 0 : 6 });
const club = (team: string, season: DvpFigures, last: DvpFigures, ruc = season) => ({
  team, games: 1,
  cells: (["ALL", "DEF", "MID", "RUC", "FWD"] as const).map((position) => ({
    position, season: position === "RUC" ? ruc : season, last,
    rounds: [{ ...season, opponent: "Carlton" }, { ...f(null, null), opponent: null }],
  })),
});
const board: DvpBoard = {
  season: 2026, rounds: [{ round: 0, label: "OR" }, { round: 1, label: "R1" }],
  league: { ALL: 70, DEF: 70, MID: 70, RUC: null, FWD: 70 },
  teams: [club("Footscray", f(80, -3), f(60, 6)), club("Sydney", f(75, 4.2), f(75, 1), f(null, null))],
};
const params = (raw = {}) => parseRolesParams({ stat: "dvp", ...raw });
const order = (raw = {}) => sortClubs(board, params(raw)).map((t) => t.team);

test("clubs sort by the figure shown, over the season or the last 5; no figure goes last", () => {
  expect(order()).toEqual(["Sydney", "Footscray"]);                                  // +4.2, −3
  expect(order({ show: "count" })).toEqual(["Footscray", "Sydney"]);                 // 80, 75
  expect(order({ last: "5" })).toEqual(["Footscray", "Sydney"]);                     // +6, +1
  expect(order({ sort: "ruc" })).toEqual(["Footscray", "Sydney"]);
  expect(order({ sort: "ruc", dir: "asc" })).toEqual(["Footscray", "Sydney"]);
  expect(order({ sort: "club", dir: "asc" })).toEqual(["Sydney", "Footscray"]);      // Western Bulldogs
  expect(order({ pos: "DEF", sort: "last" })).toEqual(["Footscray", "Sydney"]);
  expect(order({ pos: "DEF", sort: "r0" })).toEqual(["Sydney", "Footscray"]);
});

test("bands change past 2 and 5 points", () => {
  expect([5.1, 5, 2.1, 2, 0, -2, -2.1, -5, -5.1].map((v) => band(v, 1))).toEqual(
    ["much-more", "more", "more", "same", "same", "same", "less", "less", "much-less"]);
  expect([-5.4, -5.6, 2.04].map((v, i) => band(v, i === 2 ? 1 : 0))).toEqual(["less", "much-less", "same"]);   // as printed
});

test("differences are signed, a rounded zero isn't, and points are plain", () => {
  expect([3.14, -2.5, -0.01, null].map((v) => formatFigure(v, params(), 1))).toEqual(["+3.1", "−2.5", "0.0", "—"]);
  expect(formatFigure(71.24, params({ show: "count" }), 1)).toBe("71.2");
});

test("the summary shows each figure with its place, and Points adds the league average", () => {
  const { rerender } = render(<DvpTable board={board} params={params()} />);
  const rows = () => screen.getAllByRole("row").slice(1).map((r) => r.textContent);
  expect(rows()[0]).toMatch(/Sydney.*\+4\.2 1st/);
  expect(rows()[1]).toMatch(/Western Bulldogs−3\.0 2nd/);
  rerender(<DvpTable board={board} params={params({ show: "count" })} />);
  expect(rows()[0]).toMatch(/Western Bulldogs80\.0 1st/);
  expect(rows()[2]).toContain("League average");
});

test("one position is a grid by round, naming the opponent and marking byes", () => {
  render(<DvpTable board={board} params={params({ pos: "DEF" })} />);
  expect(screen.getByRole("cell", { name: "Opening Round v Carlton: +4, 6 scores" })).toHaveTextContent("+4");
  expect(screen.getAllByRole("cell", { name: "R1: bye" })).toHaveLength(2);
  expect(screen.getByRole("columnheader", { name: "Last 5" })).toBeInTheDocument();
});

test("URL settings: only valid ones are kept, and they go when the stat or view changes", () => {
  const odd = params({ show: "share", sort: "r5", last: "3", pos: "INT" });
  expect([odd.show, odd.sort, odd.last, odd.pos]).toEqual(["diff", undefined, undefined, undefined]);
  const p = params({ show: "count", sort: "mid", last: "5" });
  expect(rolesHref(p, {})).toBe("/fantasy/data?stat=dvp&show=count&last=5&sort=mid");
  expect(rolesHref(p, { stat: "cba" })).toBe("/fantasy/data?stat=cba");
  expect(rolesHref(p, { pos: "RUC" })).toBe("/fantasy/data?stat=dvp&show=count&pos=RUC");
  expect(rolesHref(params({ pos: "RUC", sort: "r5" }), { pos: "MID" })).toBe("/fantasy/data?stat=dvp&pos=MID&sort=r5");
  expect(parseRolesParams({ stat: "cba", show: "diff", last: "5" }).show).toBe("share");
});
