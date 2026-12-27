import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import { OutOfPositionControls } from "@/components/out-of-position-controls";
import { OutOfPositionTable } from "@/components/out-of-position-table";
import type { OutOfPositionBoard, OutOfPositionPlayer } from "@/lib/api";
import { filterPlayers, outOfPositionHref, parseOutOfPositionParams, reasons } from "@/lib/out-of-position";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));

const player = (o: Partial<OutOfPositionPlayer> = {}): OutOfPositionPlayer => ({
  player_id: "1", name: "Joe Richards", team: "Port Adelaide", listed: ["FWD"], role: "INS", evidence: "strong",
  group: "target", named: "MID", named_games: 4, games: 5, last_round: 24, cba_share: 0.496, ruck_share: 0, kick_in_share: 0, stops: 3.2,
  shots: 1, recent_avg: 95.2, compared_with: "FWD", was: null, ...o,
});
const board: OutOfPositionBoard = {
  season: 2026, round: 24, window: 3, typical: { DEF: 66, MID: 75, RUC: null, FWD: 63.3 }, players: [],
};

test("params: only known values are kept, and the URL leaves out what isn't set", () => {
  const p = parseOutOfPositionParams({ season: "2026", round: "-1", listed: "FWD", playing: "INS", q: " joe " });
  expect(outOfPositionHref(p, {})).toBe("/fantasy/dpp-watch?season=2026&round=-1&listed=FWD&playing=INS&q=joe");
  expect(outOfPositionHref(parseOutOfPositionParams({ season: "x", round: "-2", listed: "INS", playing: "MID" }), {}))
    .toBe("/fantasy/dpp-watch");
});

test("the window is 3, 5 or 8, with 5 left out of the URL", () => {
  const href = (window: string) => outOfPositionHref(parseOutOfPositionParams({ window }), {});
  expect(["3", "5", "8", "4"].map(href)).toEqual(["/fantasy/dpp-watch?window=3", "/fantasy/dpp-watch",
    "/fantasy/dpp-watch?window=8", "/fantasy/dpp-watch"]);
  render(<OutOfPositionControls params={parseOutOfPositionParams({ window: "3", listed: "FWD" })} season={2026} round={12}
                                seasons={[{ season: 2026, rounds: [12] }]} />);
  expect(screen.getByRole("link", { name: "Last 3" })).toHaveAttribute("aria-current", "true");
  expect(screen.getByRole("link", { name: "Last 5" })).toHaveAttribute("href", "/fantasy/dpp-watch?listed=FWD");
});

test("filters by any listed position, role and name", () => {
  const all = [player(), player({ player_id: "2", name: "Rory Lobb", listed: ["DEF", "FWD"], role: "RUC" })];
  const ids = (raw: Record<string, string>) => filterPlayers(all, parseOutOfPositionParams(raw)).map((p) => p.player_id);
  expect(ids({ listed: "FWD" })).toEqual(["1", "2"]);
  expect(ids({ listed: "DEF" })).toEqual(["2"]);
  expect(ids({ playing: "INS" })).toEqual(["1"]);
  expect(ids({ q: "lobb" })).toEqual(["2"]);
});

test("the reasons give the team sheet, then the stat for that role", () => {
  expect(reasons(player())).toEqual(["Named in midfield 4 of 5", "50% of centre bounces"]);
  expect(reasons(player({ role: "RUC", named: null, ruck_share: 0.41 }))).toEqual(["No regular named position", "41% of ruck contests"]);
  expect(reasons(player({ role: "DEF", named: "DEF" }))[1]).toBe("3.2 intercepts and spoils a game");
  expect(reasons(player({ role: "DEF", kick_in_share: 0.36 }))[1]).toBe("36% of kick-ins");
  expect(reasons(player({ kick_in_share: 0.24 }))).toEqual(["Named in midfield 4 of 5", "50% of centre bounces", "24% of kick-ins"]);
  expect(reasons(player({ role: "DEF", named: "DEF", was: "OUT" }))[2]).toBe("Was an outside midfielder");
  expect(reasons(player({ role: "FWD", named: "FWD" }))).toEqual(["Named forward 4 of 5", "1.0 shots at goal a game"]);
});

test("a row shows the role, its evidence and his score beside his listed position's average", () => {
  render(<OutOfPositionTable id="t" title="Targets" note="Note" empty="None" board={board} players={[player()]} />);
  const row = within(screen.getByRole("row", { name: /Joe Richards/ }));
  expect(row.getByText("Inside midfield").querySelector("[data-role=INS]")).toHaveAttribute("aria-hidden");
  expect(row.getByText("Strong")).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "Last 3 avg" })).toBeInTheDocument();
  expect(row.getByText("95.2")).toBeInTheDocument();
  expect(row.getByText("FWD avg 63")).toBeInTheDocument();
  expect(row.getByRole("link", { name: "Joe Richards" })).toHaveAttribute("href", "/fantasy?season=2026&round=24&player=1");
});

test("an empty group says so", () => {
  render(<OutOfPositionTable id="t" title="Targets" note="Note" empty="No one right now." board={board} players={[]} />);
  expect(screen.getByText("No one right now.")).toBeInTheDocument();
  expect(screen.queryByRole("table")).toBeNull();
});

test("the selects write the URL; a new season goes to its latest round", () => {
  render(<OutOfPositionControls params={parseOutOfPositionParams({ season: "2026", round: "12" })} season={2026} round={12}
                                seasons={[{ season: 2027, rounds: [-1] }, { season: 2026, rounds: [-1, 0, 12] }]} />);
  fireEvent.change(screen.getByLabelText("Playing as"), { target: { value: "OUT" } });
  expect(push).toHaveBeenLastCalledWith("/fantasy/dpp-watch?season=2026&round=12&playing=OUT", { scroll: false });
  fireEvent.change(screen.getByLabelText("Season"), { target: { value: "2027" } });
  expect(push).toHaveBeenLastCalledWith("/fantasy/dpp-watch?season=2027", { scroll: false });
  expect(screen.getByRole("option", { name: "Pre-season" })).toBeInTheDocument();
});
