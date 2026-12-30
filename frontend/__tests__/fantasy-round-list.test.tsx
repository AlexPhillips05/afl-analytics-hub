import { render, screen, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import { FantasyRoundList } from "@/components/fantasy-round-list";
import type { FantasyEstimate, FantasyFixture, FantasyRound } from "@/lib/api";
import { fantasyHref, parseFantasyParams, roundList, groupRound } from "@/lib/fantasy";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
beforeEach(() => push.mockClear());

const fixture = (id: string, home: string, away: string): FantasyFixture => ({
  fixture_id: id, start_time: "2027-03-17T08:30:00Z", home, away, venue: "S.C.G.", home_win_prob: 0.6,
  pred_home_margin: 9.4, home_score: null, away_score: null, weather: null,
});
const est = (fixture_id: string, team: string, name: string, score: number,
  over: Partial<FantasyEstimate> = {}): FantasyEstimate => ({
  fixture_id, player_id: name.toLowerCase().replace(/ /g, "-"), name, status: "selected", position: "C",
  expected_tog: 80, expected_score: score, p10: score - 25, p50: score, p90: score + 28, stats: {}, team,
  start_time: null, opponent: null, ...over,
});
const data: FantasyRound = {
  season: 2026, round: 10,
  fixtures: [fixture("f1", "Sydney", "Geelong"), fixture("f2", "Fremantle", "Footscray")],
  games: [
    est("f2", "Fremantle", "Caleb Serong", 101),
    est("f1", "Geelong", "Max Holmes", 95),
    est("f1", "Sydney", "Chad Warner", 112, { status: "bench" }),
    est("f2", "Footscray", "Marcus Bontempelli", 108, { status: "emergency" }),
  ],
};
const positions = new Map([["chad-warner", ["MID"]], ["caleb-serong", ["MID"]], ["max-holmes", ["DEF", "MID"]],
  ["marcus-bontempelli", ["MID", "FWD"]]]);
const props = (raw: Record<string, string> = {}) => ({
  data, roundName: "Round 10", params: parseFantasyParams({ view: "round", ...raw }), season: 2026, panelRound: 9,
  source: "live" as const, positions,
});
const rows = () => screen.getAllByRole("row").filter((r) => r.hasAttribute("data-player"));

test("roundList: every player in the round, highest expected score first, with his game and tag", () => {
  const list = roundList(groupRound(data));
  expect(list.map((r) => r.estimate.name)).toEqual(["Chad Warner", "Marcus Bontempelli", "Caleb Serong", "Max Holmes"]);
  expect(list.map((r) => r.status)).toEqual(["INT", "Emergency", null, null]);
  expect(list[3]).toMatchObject({ side: "away", fixture: { fixture_id: "f1" } });
});

test("the layout lives in the URL only in the round view, players by default", () => {
  expect(parseFantasyParams({}).layout).toBe("players");
  expect(fantasyHref(parseFantasyParams({ view: "round", layout: "games" }))).toBe("/fantasy?view=round&layout=games");
  expect(fantasyHref(parseFantasyParams({ view: "round", layout: "games" }), { view: "rankings" })).toBe("/fantasy");
  expect(parseFantasyParams({ layout: "x" }).layout).toBe("players");
});

test("one ranked list across the round's games, each row with positions, tag and opponent", () => {
  render(<FantasyRoundList {...props()} />);
  expect(screen.getByRole("heading", { name: "Round 10 players" })).toBeInTheDocument();
  expect(rows().map((r) => r.getAttribute("data-player")))
    .toEqual(["Chad Warner", "Marcus Bontempelli", "Caleb Serong", "Max Holmes"]);
  const warner = rows()[0];
  expect(within(warner).getByText("1")).toBeInTheDocument();
  // Positions and tag sit in the Pos cell right after the player, at every width.
  expect(within(warner).getAllByText("MID")).toHaveLength(1);
  expect(within(warner).getAllByText("INT")).toHaveLength(1);
  const cells = within(warner).getAllByRole("cell");
  expect(cells[0]).toHaveTextContent("MID");
  expect(cells[0]).toHaveTextContent("INT");
  expect(within(warner).getByText(/^vs Geelong/)).toBeInTheDocument();
  expect(within(warner).getByRole("img", { name: "Expected 112, 10–90% outcome range 87 to 140" })).toBeInTheDocument();
  expect(within(rows()[3]).getByText(/^at Sydney/)).toBeInTheDocument();
});

test("the position filter and search narrow the list, ranks stay overall", () => {
  render(<FantasyRoundList {...props({ position: "DEF" })} />);
  expect(rows().map((r) => r.getAttribute("data-player"))).toEqual(["Max Holmes"]);
  expect(within(rows()[0]).getByText("4")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("1 of 4 players shown");
});

test("search by name", () => {
  render(<FantasyRoundList {...props({ q: "bont" })} />);
  expect(rows().map((r) => r.getAttribute("data-player"))).toEqual(["Marcus Bontempelli"]);
});

test("a player in a wet game carries the drop beside his opponent, with the forecast for screen readers", () => {
  const wet = { ...data, fixtures: [{ ...data.fixtures[0], weather: { kind: "forecast" as const, rain_mm: 18, wind_kmh: 40 } },
    data.fixtures[1]] };
  render(<FantasyRoundList {...props()} data={wet} />);
  const warner = rows().find((r) => r.getAttribute("data-player") === "Chad Warner")!;
  expect(within(warner).getByTitle("Very wet: 18mm of rain forecast at the ground on the day")).toBeInTheDocument();
  const serong = rows().find((r) => r.getAttribute("data-player") === "Caleb Serong")!;
  expect(within(serong).queryByTitle(/wet/i)).toBeNull();
});

test("DvP says it is noisy until five rounds are played, and not when it is last season's", () => {
  const show = (dvp_rounds: number | null) =>
    render(<FantasyRoundList {...props()} data={{ ...data, dvp_season: 2026, dvp_rounds }} />);
  const early = show(2);
  expect(screen.getByText("DvP is noisy until 5 rounds have been played").parentElement).toHaveTextContent("(2 so far)");
  early.unmount();
  for (const rounds of [5, null]) {
    const view = show(rounds);
    expect(screen.queryByText(/DvP is noisy/)).toBeNull();
    view.unmount();
  }
});

test("match-up, projection to two decimals, then his averages; a dash where there is nothing", () => {
  const form = { last: [100, 90, 95, 80, 85], opponent: [[2026, 110], [2024, 91]] as [number, number][], venue: [],
    this_season: null, last_season: [97.25, 21] as [number, number] };
  const games = data.games.map((g) => (g.name === "Chad Warner"
    ? { ...g, expected_score: 112.346, form, dvp: { position: "MID", diff: -5.4 } } : g));
  const view = render(<FantasyRoundList {...props()} data={{ ...data, games, dvp_season: 2025 }} />);
  expect(screen.getAllByRole("columnheader").map((h) => h.textContent!.replace(/^10–90% Outcome Range.*/, "Range")))
    .toEqual(["Player", "Pos", "Proj", "Opp", "DvP", "2025 avg", "L5", "L3", "L1", "L3 v Opp", "L3 Venue", "Range"]);
  const cells = within(rows()[0]).getAllByRole("cell");
  expect(cells[1]).toHaveTextContent("Projected score 112.35");
  expect(cells[2]).toHaveTextContent("Geelong");
  expect(cells[3]).toHaveTextContent("−5.4");
  expect(cells[3]).toHaveClass("bg-below-2");
  expect(cells.slice(4, 10).map((c) => c.textContent)).toEqual(["97.3", "90.0", "95.0", "100", "100.5", "–No games"]);
  expect(cells[8]).toHaveAttribute("title", "110 (2026), 91 (2024)");
  view.unmount();
  // Once anyone has played, the column is this season's for everyone.
  render(<FantasyRoundList {...props()} data={{ ...data, games: games.map((g) => (g.name === "Max Holmes"
    ? { ...g, form: { ...form, this_season: [88, 2] as [number, number] } } : g)) }} />);
  expect(screen.getByRole("columnheader", { name: "2026 avg" })).toBeInTheDocument();
  expect(within(rows()[0]).getAllByRole("cell")[4]).toHaveTextContent("No games");
});
