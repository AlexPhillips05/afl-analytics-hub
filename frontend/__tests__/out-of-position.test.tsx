import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import { OutOfPositionControls, OutOfPositionViews, PositionUpdatesControls } from "@/components/out-of-position-controls";
import { OutOfPositionTable, Why } from "@/components/out-of-position-table";
import { PositionUpdateTable } from "@/components/position-updates-table";
import type { OutOfPositionBoard, OutOfPositionPlayer, PositionGain, RoleReason } from "@/lib/api";
import {
  callDetail, filterGains, filterPlayers, outOfPositionHref, parseOutOfPositionParams, possibleReason, reasons,
  tally,
} from "@/lib/out-of-position";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));

const player = (o: Partial<OutOfPositionPlayer> = {}): OutOfPositionPlayer => ({
  player_id: "1", name: "Joe Richards", team: "Port Adelaide", listed: ["FWD"], role: "INS", evidence: "strong",
  group: "target", named: "MID", named_games: 4, games: 5, last_round: 24, cba_share: 0.496, ruck_share: 0, kick_in_share: 0, stops: 3.2,
  shots: 1, recent_avg: 95.2, compared_with: "FWD", was: null, reason: null, swap: null, ...o,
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
                                seasons={[{ season: 2026, rounds: [12], updates: [] }]} />);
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
  expect(row.getAllByRole("cell")[0]).toHaveTextContent(/^MID Inside Strong/);
  expect(row.getByText("Strong")).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "Last 3 avg" })).toBeInTheDocument();
  expect(row.getByText("95.2")).toBeInTheDocument();
  expect(row.getByText("FWD avg 63")).toBeInTheDocument();
  expect(row.getByRole("link", { name: "Joe Richards" })).toHaveAttribute("href", "/fantasy?season=2026&round=24&player=1");
});

test("only midfielders need a word beside the position chip", () => {
  const roles = ["DEF", "INS", "OUT", "RUC", "FWD"] as const;
  render(<OutOfPositionTable id="t" title="Targets" note="Note" empty="None" board={board}
                             players={roles.map((role) => player({ player_id: role, name: role, role }))} />);
  const shown = screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[0].textContent?.split("Strong")[0].trim());
  expect(shown).toEqual(["DEF", "MID Inside", "MID Outside", "RUC", "FWD"]);
});

test("an empty group says so", () => {
  render(<OutOfPositionTable id="t" title="Targets" note="Note" empty="No one right now." board={board} players={[]} />);
  expect(screen.getByText("No one right now.")).toBeInTheDocument();
  expect(screen.queryByRole("table")).toBeNull();
});

test("the selects write the URL; a new season goes to its latest round", () => {
  render(<OutOfPositionControls params={parseOutOfPositionParams({ season: "2026", round: "12" })} season={2026} round={12}
                                seasons={[{ season: 2027, rounds: [-1], updates: [] }, { season: 2026, rounds: [-1, 0, 12], updates: [5] }]} />);
  fireEvent.change(screen.getByLabelText("Playing as"), { target: { value: "OUT" } });
  expect(push).toHaveBeenLastCalledWith("/fantasy/dpp-watch?season=2026&round=12&playing=OUT", { scroll: false });
  fireEvent.change(screen.getByLabelText("Season"), { target: { value: "2027" } });
  expect(push).toHaveBeenLastCalledWith("/fantasy/dpp-watch?season=2027", { scroll: false });
  expect(screen.getByRole("option", { name: "Pre-season" })).toBeInTheDocument();
});

const gain = (o: Partial<PositionGain> = {}): PositionGain => ({
  player_id: "1", name: "Joe Richards", team: "Port Adelaide", before: ["FWD"], after: ["MID", "FWD"], position: "MID",
  call: "strong", role: "INS", flagged_round: 5, reason: null, swap: null, ...o,
});
const gains = [
  gain(), gain({ player_id: "2", name: "Rory Lobb", call: "possible" }),
  gain({ player_id: "3", name: "Tom Sparrow", call: "earlier", flagged_round: 3 }),
  gain({ player_id: "4", name: "Kyle Langford", after: ["DEF", "MID", "FWD"], call: "missed", role: null, flagged_round: null }),
  gain({ player_id: "5", name: "Nic Martin", before: [], position: null, call: "unlisted", role: null, flagged_round: null }),
];

test("each view's URL keeps only its own filters", () => {
  const p = parseOutOfPositionParams({ view: "updates", season: "2026", round: "5", listed: "FWD", call: "missed", q: "joe" });
  expect(outOfPositionHref(p, {})).toBe("/fantasy/dpp-watch?view=updates&season=2026&call=missed&q=joe");
  expect(outOfPositionHref(p, { view: undefined })).toBe("/fantasy/dpp-watch?season=2026&round=5&listed=FWD&q=joe");
  expect(parseOutOfPositionParams({ view: "x", call: "x" })).toMatchObject({ view: undefined, call: undefined });
});

test("earlier calls and players with no position before aren't counted as flagged", () => {
  expect(tally(gains)).toEqual({ added: 4, flagged: 2, earlier: 1 });
  const ids = (call: string) => filterGains(gains, parseOutOfPositionParams({ call })).map((g) => g.player_id);
  expect([ids("flagged"), ids("earlier"), ids("missed"), ids("")]).toEqual([["1", "2"], ["3"], ["4"], ["1", "2", "3", "4", "5"]]);
  expect(callDetail(gains[0])).toBe("Playing inside midfield");
  expect(callDetail(gains[2])).toBe("Playing inside midfield, last flagged after Round 3");
  expect(callDetail(gain({ call: "earlier", flagged_round: -1 }))).toBe("Playing inside midfield, last flagged pre-season");
  expect(callDetail(gains[3])).toBeNull();
});

test("an update lists each player's new position and our call; its counts ignore the filters", () => {
  render(<PositionUpdateTable season={2026} update={{ after_round: 5, not_given: 11, gained: gains }} shown={gains.slice(0, 4)} />);
  expect(screen.getByRole("heading", { name: "After Round 5" })).toBeInTheDocument();
  expect(screen.getByText("2 of 4 flagged just before the update, 1 more earlier. 11 other calls weren't given the position.")).toBeInTheDocument();
  const row = (name: RegExp) => within(screen.getByRole("row", { name }));
  expect(row(/Joe Richards/).getByText("Strong")).toBeInTheDocument();
  expect(row(/Joe Richards/).getByText("DPP")).toBeInTheDocument();
  expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Player", "Old", "Updated", "Our call"]);
  expect(row(/Joe Richards/).getAllByRole("cell").slice(0, 2).map((c) => c.textContent)).toEqual(["FWD", "MIDFWDDPPAdded MID"]);
  expect(row(/Sparrow/).getByText("Earlier")).toBeInTheDocument();
  expect(row(/Langford/).getByText("TPP")).toBeInTheDocument();
  expect(row(/Langford/).getByText("Not flagged")).toBeInTheDocument();
  expect(screen.queryByRole("row", { name: /Nic Martin/ })).toBeNull();
});

test("the view switch drops a season that has had no update, and updates list only seasons with one", () => {
  const seasons = [{ season: 2027, rounds: [-1], updates: [] }, { season: 2026, rounds: [-1, 5], updates: [5] }];
  const { rerender } = render(<OutOfPositionViews params={{ season: 2027 }} seasons={seasons} season={2027} />);
  const link = () => screen.getByRole("link", { name: "Position updates" });
  expect(link()).toHaveAttribute("href", "/fantasy/dpp-watch?view=updates");
  rerender(<OutOfPositionViews params={{ season: 2026 }} seasons={seasons} season={2026} />);
  expect(link()).toHaveAttribute("href", "/fantasy/dpp-watch?view=updates&season=2026");
  render(<PositionUpdatesControls params={{ view: "updates" }} seasons={seasons} season={2026} />);
  expect(screen.queryByRole("option", { name: "2027" })).toBeNull();
  expect(screen.getByRole("group", { name: "Our call based on" })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Our call"), { target: { value: "missed" } });
  expect(push).toHaveBeenLastCalledWith("/fantasy/dpp-watch?view=updates&call=missed", { scroll: false });
});

const butters = { name: "Zak Butters", status: "injured", injury: "Ankle", estimated_return: "1-2 weeks" } as const;
const why = (o: Partial<RoleReason> = {}): RoleReason => ({
  job: "centre_bounces", with_share: 0.211, without_share: 0.419, players: [butters], ...o,
});

test("a possible reason names who is missing, then the share with and without him", () => {
  expect(possibleReason(why(), false)).toEqual({
    missing: "Zak Butters out (ankle, 1-2 weeks).", shares: "Centre bounces: 21% with him, 42% without." });
  expect(possibleReason(why(), true).missing).toBe("Zak Butters was out (ankle).");
  const missing = (injury: string, estimated_return: string) =>
    possibleReason(why({ players: [{ ...butters, injury, estimated_return }] }), false).missing;
  expect(missing("ACL", "Season")).toBe("Zak Butters out (ACL, out for the season).");
  expect(missing("Calf", "TBC")).toBe("Zak Butters out (calf, return TBC).");
  const several = why({ job: "kick_ins", players: [
    { name: "Clayton Oliver", status: "left", injury: null, estimated_return: null },
    { name: "Steven May", status: "out", injury: null, estimated_return: null }] });
  expect(possibleReason(several, false)).toEqual({
    missing: "Clayton Oliver left the club; Steven May out.", shares: "Kick-ins: 21% with Clayton Oliver, 42% without." });
});

test("the row gives the possible reason, or says there is no clear one", () => {
  render(<OutOfPositionTable id="t" title="Targets" note="Note" empty="None" board={board}
                             players={[player({ reason: why() }), player({ player_id: "2", name: "Rory Lobb" })]} />);
  expect(screen.getByRole("row", { name: /Joe Richards/ })).toHaveTextContent("Possible reason: Zak Butters out (ankle, 1-2 weeks).");
  expect(screen.getByRole("row", { name: /Rory Lobb/ })).toHaveTextContent("No clear reason in the team list");
});

test("a flagged player's update gives the reason as at that board; a missed one has none to give", () => {
  const list = [gain({ reason: why() }), gains[1], gains[3]];
  render(<PositionUpdateTable season={2026} update={{ after_round: 5, not_given: 0, gained: list }} shown={list} />);
  expect(screen.getByRole("row", { name: /Joe Richards/ })).toHaveTextContent("Possible reason: Zak Butters out");
  expect(screen.getByRole("row", { name: /Rory Lobb/ })).toHaveTextContent("No clear reason in the team list");
  expect(screen.getByRole("row", { name: /Langford/ })).not.toHaveTextContent(/reason/i);
});

test("a swap is a reason of its own, or follows the teammate who is out", () => {
  const swap = { name: "Xavier O'Halloran", role: "FWD" } as const;
  const { rerender } = render(<Why reason={null} swap={swap} preseason={false} />);
  const text = () => document.body.textContent;
  expect(text()).toBe("Possible reason: swapped roles with Xavier O'Halloran, now playing forward.");
  rerender(<Why reason={why()} swap={swap} preseason={false} />);
  expect(text()).toBe("Possible reason: Zak Butters out (ankle, 1-2 weeks). Centre bounces: 21% with him, 42% without."
    + " Also swapped roles with Xavier O'Halloran, now playing forward.");
  rerender(<Why reason={null} swap={swap} preseason />);
  expect(text()).toBe("Possible reason: swapped roles with Xavier O'Halloran, who finished the season playing forward.");
});
