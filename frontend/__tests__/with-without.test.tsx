import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));

import { WithWithoutControls, WithWithoutViews } from "@/components/with-without-controls";
import { WithWithoutTable } from "@/components/with-without-table";
import type { WithWithoutBoard, WithWithoutPlayer, WithWithoutRow } from "@/lib/api";
import {
  backLabel, clubNames, departure, findPlayers, parseWithWithoutParams, shareChange, signed, sortRows, withWithoutHref,
} from "@/lib/with-without";

const player = (id: string, name: string, team: string, o: Partial<WithWithoutPlayer> = {}): WithWithoutPlayer =>
  ({ player_id: id, name, team, games: 20, missed: 4, avg: 80, left: false, now: null, ...o });
const figures = (games: number, avg: number, cba: number | null) =>
  ({ games, avg, cba_share: cba, kick_in_share: 0, ruck_share: null });
const row = (id: string, name: string, likely: number, cba: [number | null, number | null], o: Partial<WithWithoutRow> = {}): WithWithoutRow => ({
  player_id: id, name, left: false, now: null, positions: ["MID"], together: figures(30, 70, cba[0]), without: figures(6, 70 + likely * 9, cba[1]),
  diff: likely * 9, likely,
  without_games: [{ season: 2026, round: "R9", opponent: "Footscray", fantasy: 111, cba_share: 0.51, kick_in_share: 0, ruck_share: null }],
  ...o,
});
const rows = [row("a", "Willem Drew", -0.7, [0.64, 0.49]), row("b", "Jase Burgoyne", 3.6, [0.05, 0.51]), row("c", "Aliir Aliir", 1, [null, null])];
const butters = player("z", "Zak Butters", "Port Adelaide");
const board: WithWithoutBoard = { view: "benefits", back: "2", first_season: 2025, season: 2026, player: butters, missed: 6, rows };

beforeEach(() => push.mockClear());

test("the URL keeps only what differs from the defaults", () => {
  const p = parseWithWithoutParams({ view: "player", player: "CD_I1", back: "all", sort: "cba", dir: "asc", q: " joe " });
  expect(withWithoutHref(p)).toBe("/fantasy/with-without?view=player&player=CD_I1&back=all&sort=cba&dir=asc&q=joe");
  expect(withWithoutHref(parseWithWithoutParams({ view: "benefits", back: "2", player: "a/b", sort: "x", dir: "asc" })))
    .toBe("/fantasy/with-without");
});

test("rows sort by any column, a share by its change, and a missing one goes last", () => {
  const order = (raw = {}) => sortRows(rows, parseWithWithoutParams(raw)).map((r) => r.player_id).join("");
  expect(order()).toBe("bca");
  expect(order({ sort: "cba" })).toBe("bac");
  expect(order({ sort: "cba", dir: "asc" })).toBe("abc");
  expect(order({ sort: "player" })).toBe("cba");
  const few = row("d", "Al Few", 0, [null, null], { together: figures(3, 70, null) });
  expect(sortRows([...rows, few], { sort: "gameswith", dir: "asc" })[0].player_id).toBe("d");
});

test("figures as printed", () => {
  expect([3.64, -0.66, -0.04].map(signed)).toEqual(["+3.6", "−0.7", "0.0"]);
  expect([shareChange(0.05, 0.51), shareChange(0, null), shareChange(null, 0.2)]).toEqual(["5% → 51%", "—", "— → 20%"]);
  expect([backLabel("1", 2026), backLabel("2", 2026), backLabel("3", 2022), backLabel("all", 2026)])
    .toEqual(["2026", "2025–2026", "2021–2022", "2021–2026"]);
});

test("a player off the club's list shows the club he is at, or Former", () => {
  expect([{ left: false, now: null }, { left: true, now: "Footscray" }, { left: true, now: null }].map(departure))
    .toEqual([null, "Now WBD", "Former"]);
  render(<WithWithoutControls params={{}} season={2026} chosen={butters} clubs={["Port Adelaide"]} club="Port Adelaide"
    mates={[{ ...butters, left: true, now: "Geelong" }, player("y", "Ollie Lord", "Port Adelaide", { left: true })]} />);
  expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(expect.arrayContaining(["Zak Butters (now GEE)", "Ollie Lord (former)"]));
});

test("clubs go by the name shown; search ignores case", () => {
  const players = [player("1", "Top Gun", "Sydney", { avg: 120, missed: 0 }), player("2", "Zoe Best", "Sydney", { avg: 90 }),
    player("3", "Gone Now", "Sydney", { avg: 110, left: true }), player("4", "Al Pup", "Footscray", { games: 2 })];
  expect(clubNames(players)).toEqual(["Sydney", "Footscray"]);     // Western Bulldogs
  expect(findPlayers({ season: 2026, players }, "GO").map((p) => p.player_id)).toEqual(["3"]);
});

test("the table opens a row's games without him", () => {
  render(<WithWithoutTable board={board} params={{}} />);
  const [first] = screen.getAllByRole("rowheader");
  expect(first).toHaveTextContent("Jase Burgoyne");
  expect(first.closest("tr")).toHaveTextContent("+32.4+3.65% → 51%70.0102.4306");
  expect(screen.getByRole("columnheader", { name: /^Likely to last\s↓$/ })).toHaveAttribute("aria-sort", "descending");
  fireEvent.click(within(first).getByRole("button"));
  expect(within(first).getByRole("button")).toHaveAttribute("aria-expanded", "true");
  const games = screen.getByRole("table", { name: "Jase Burgoyne’s games without Zak Butters" });
  expect(within(games).getByRole("row", { name: /2026 R9 v .*Bulldogs/ })).toHaveTextContent("11151%");
  expect(screen.queryByRole("columnheader", { name: "Kick-ins" })).toBeNull();        // nobody took any
  expect(screen.getByText(/Average 102\.4 without him, 70\.0 with him\.$/)).toBeInTheDocument();
  fireEvent.click(within(screen.getAllByRole("row")[2]).getByText("+3.6"));            // anywhere on the row
  expect(screen.queryByRole("table", { name: /games without/ })).toBeNull();
});

test("One player: the rows are who was out, and those who left say so", () => {
  render(<WithWithoutTable board={{ ...board, view: "player", rows: [row("a", "Ollie Lord", 1, [0, 0], { left: true })] }} params={{ view: "player" }} />);
  const header = screen.getByRole("rowheader");
  expect(header).toHaveTextContent("Former");
  fireEvent.click(within(header).getByRole("button"));
  expect(screen.getByRole("table", { name: "Zak Butters’s games without Ollie Lord" })).toBeInTheDocument();
});

test("the controls change the URL; a new club asks for its player, and the view keeps the player", () => {
  const params = { player: "z", back: "all" as const };
  render(<><WithWithoutViews params={params} /><WithWithoutControls params={{ ...params, q: "x" }} season={2026} chosen={butters}
    clubs={["Port Adelaide", "Footscray"]} club="Port Adelaide" mates={[butters]} /></>);
  expect(screen.getByRole("link", { name: "One player" })).toHaveAttribute("href", "/fantasy/with-without?view=player&player=z&back=all");
  fireEvent.change(screen.getByLabelText("Club"), { target: { value: "Footscray" } });
  expect(push).toHaveBeenLastCalledWith("/fantasy/with-without?club=Footscray&back=all", { scroll: false });
  fireEvent.change(screen.getByLabelText("Look back"), { target: { value: "2" } });
  expect(push).toHaveBeenLastCalledWith("/fantasy/with-without?player=z", { scroll: false });
});

test("nothing is chosen at first: a club, then one of its players", () => {
  const { rerender } = render(<WithWithoutControls params={{}} season={2026} clubs={["Port Adelaide"]} mates={[]} />);
  expect(screen.getByLabelText("Club")).toHaveDisplayValue("Choose a club");
  expect(screen.getByLabelText("Missing player")).toHaveDisplayValue("Choose a club first");
  fireEvent.change(screen.getByLabelText("Club"), { target: { value: "Port Adelaide" } });
  expect(push).toHaveBeenLastCalledWith("/fantasy/with-without?club=Port+Adelaide", { scroll: false });
  const params = parseWithWithoutParams({ club: "Port Adelaide" });
  rerender(<WithWithoutControls params={params} season={2026} clubs={["Port Adelaide"]} club="Port Adelaide" mates={[butters]} />);
  expect(screen.getByLabelText("Missing player")).toHaveDisplayValue("Choose a player");
  fireEvent.change(screen.getByLabelText("Missing player"), { target: { value: "z" } });
  expect(push).toHaveBeenLastCalledWith("/fantasy/with-without?player=z", { scroll: false });
});
