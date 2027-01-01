import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { WorkingPanel } from "@/components/working-panel";
import type { LineupNote } from "@/lib/api";
import { LINEUP, UPCOMING } from "@/lib/samples";

test("a lineup adjustment shows as a row and names who is out", () => {
  render(<WorkingPanel game={LINEUP} />);
  expect(screen.getAllByText("Lineup")).toHaveLength(2);
  expect(screen.getByText("−31")).toBeInTheDocument();
  expect(screen.getByText(/Nick Daicos/)).toHaveTextContent("Out: Nick Daicos −27");
});

test("no lineup row without an adjustment", () => {
  render(<WorkingPanel game={UPCOMING} />);
  expect(screen.queryByText("Lineup")).toBeNull();
});

test("an expected-lineup game says teams aren't named yet and what 0 means; a sheet game does not", () => {
  const { unmount } = render(<WorkingPanel game={{ ...LINEUP, lineup_source: "expected" }} />);
  const line = screen.getByText(/average club/);
  expect(line).toHaveTextContent(
    "Teams aren't named yet, so Lineup uses each club's likely 23, based on injuries and recent selection. "
    + "Above 0 is better than the average club this round. It updates when final teams are named.");
  unmount();
  render(<WorkingPanel game={LINEUP} />);
  expect(screen.queryByText(/average club/)).toBeNull();
});

test("one side's lineup only shows exactly one Lineup row", () => {
  render(<WorkingPanel game={{ ...LINEUP, away_lineup: null }} />);
  expect(screen.getAllByText("Lineup")).toHaveLength(1);
});

test("notes sit under a Ins and outs label", () => {
  render(<WorkingPanel game={LINEUP} />);
  expect(screen.getByText("Ins and outs")).toBeInTheDocument();
});

test("no Ins and outs label without notes", () => {
  render(<WorkingPanel game={{ ...LINEUP, lineup_notes: [] }} />);
  expect(screen.queryByText("Ins and outs")).toBeNull();
});

test("each ins-and-outs tag renders", () => {
  const home = LINEUP.home_team;
  const n = (player: string, change: LineupNote["change"], elo: number | null, since: string | null = null): LineupNote => ({ team: home, player, change, elo, since });
  const notes = [
    n("Nick Daicos", "out", -40), n("Lachie Neale", "left", -54), n("James Worpel", "back", 29),
    n("Toby Greene", "new", 32), n("Callum Mills", "out_since", null, "2026 R20"), n("Old Mate", "in", 5),
  ];
  render(<WorkingPanel game={{ ...LINEUP, lineup_notes: notes }} />);
  const text = (s: string) => screen.getByText(s);
  expect(text("Out: Nick Daicos −40")).toBeInTheDocument();
  expect(text("Left: Lachie Neale −54")).toBeInTheDocument();
  expect(text("Back: James Worpel +29")).toBeInTheDocument();
  expect(text("New: Toby Greene +32")).toBeInTheDocument();
  expect(text("Out since 2026 R20: Callum Mills")).toBeInTheDocument();
  expect(text("In: Old Mate +5")).toBeInTheDocument();
});

test("the working shows the bookmakers' tip whether or not they agree", () => {
  const market = { tip: "Sydney", home_win_prob: 0.66, pred_home_margin: 12.4, tip_correct: null, margin_error: null, bits: null };
  render(<WorkingPanel game={{ ...UPCOMING, market }} />);
  expect(screen.getByText(/Bookmakers/).closest("p")).toHaveTextContent("Bookmakers (Squiggle's consensus of the odds): Sydney 66%, by 12 pts");
});

test("the predicted score and margin range", () => {
  render(<WorkingPanel game={UPCOMING} />);
  expect(screen.getByText(/Predicted score/)).toHaveTextContent("Predicted score: Sydney 101, Geelong 92");
  expect(screen.getByText(/8 times in 10/)).toHaveTextContent("between Geelong by 34 and Sydney by 52");
});

test("rain: the points taken off the total are named, and nothing is said without any", () => {
  const { unmount } = render(<WorkingPanel game={{ ...UPCOMING, rain_points: 11.6 }} />);
  expect(screen.getByText(/Predicted score/)).toHaveTextContent(
    "Predicted score: Sydney 101, Geelong 92. Includes 12 points off the total for rain.");
  unmount();
  render(<WorkingPanel game={UPCOMING} />);
  expect(screen.queryByText(/for rain/)).toBeNull();
});
