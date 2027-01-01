import { render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";

import { ClassicTable } from "@/components/classic-table";
import type { ClassicBoard, ClassicPlayer } from "@/lib/api";
import { classicRows, parseClassicParams } from "@/lib/classic";

const player = (o: Partial<ClassicPlayer>): ClassicPlayer => ({
  player_id: "a", name: "A Player", team: "Footscray", positions: ["MID"], price: 500_000, last_change: null,
  priced_at: 47,
  avg: 60, value: 13, games: 20, breakeven: 48.6,
  ahead: [{ price: 540_400, change: 40_400, low: 500_000, high: 590_000 }], ...o,
});
const NONE = { priced_at: null, avg: null, value: null, games: null, breakeven: null, ahead: [] };
const board = (players: ClassicPlayer[], ahead = [3]): ClassicBoard => ({
  season: 2027, round: -1, price_round: 1, as_at: "2027-01-01T12:00:00+08:00", old: false, ahead, players,
});

function draw(b: ClassicBoard, raw: Record<string, string> = {}) {
  const params = parseClassicParams(raw);
  render(<ClassicTable board={b} players={classicRows(b.players, params)} params={params} />);
}

test("a row shows the price, value and the projected price with its change and range", () => {
  draw(board([player({}), player({ player_id: "b", name: "Bea Two", ...NONE, ahead: [null] })]));
  const row = screen.getByRole("row", { name: /A Player/ });
  expect(row).toHaveTextContent("Western Bulldogs");
  expect(within(row).getByText("$500k")).toBeInTheDocument();
  expect(within(row).getByText("+13.0")).toBeInTheDocument();
  expect(within(row).getByText("$540k")).toBeInTheDocument();
  expect(row.querySelector('[data-change="▲ $40k"]')).not.toBeNull();
  expect(within(row).getByRole("img", { name: "Range $500k–$590k" })).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: /Price after.R3/ })).toBeInTheDocument();
  expect(screen.getByText("Breakeven", { selector: "strong" })).toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: /Last change/ })).toBeNull();
});

test("Last change appears once a price has moved", () => {
  draw(board([player({ last_change: -12_000 })]));
  expect(screen.getByRole("columnheader", { name: /Last change/ })).toBeInTheDocument();
  expect(screen.getByRole("row", { name: /A Player/ }).querySelector('[data-change="▼ $12k"]')).not.toBeNull();
});

test("a column with no figures at all is left out, and the price takes over the sort", () => {
  draw(board([player({ ...NONE, avg: 60, games: 20 })], []), { sort: "value" });
  for (const name of [/Breakeven/, /Priced at/, /Value/, /After R/]) {
    expect(screen.queryByRole("columnheader", { name })).toBeNull();
  }
  expect(screen.getByRole("columnheader", { name: /Proj avg/ })).toBeInTheDocument();
  expect(screen.queryByText("Breakeven")).toBeNull();
  expect(screen.getByRole("columnheader", { name: "Price" })).toHaveAttribute("aria-sort", "descending");
});

test("200 rows, then the rest on request", () => {
  draw(board(Array.from({ length: 201 }, (_, i) => player({ player_id: `p${i}`, name: `Player ${i}` }))));
  expect(document.querySelectorAll("tr[data-player]")).toHaveLength(200);
  expect(screen.getByRole("link", { name: "Show 1 more (1 not shown)" })).toBeInTheDocument();
});

test("a search with no match says so", () => {
  draw(board([player({})]), { q: "zz" });
  expect(screen.getByText("No players match “zz”")).toBeInTheDocument();
});

test("a range that is all one price says so, and sorting by a projected price names the change", () => {
  draw(board([player({ ahead: [{ price: 232_000, change: 2_000, low: 230_000, high: 230_000 }] })]), { sort: "ahead0" });
  expect(screen.getByRole("img", { name: "Likely unchanged" })).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: /Price after.R3, by.change$/ })).toBeInTheDocument();
});
