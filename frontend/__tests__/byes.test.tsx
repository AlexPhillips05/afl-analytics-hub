import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";

import { ByeClubsTable, ByeRoundsTable } from "@/components/byes-table";
import type { ByeBoard, ByePlayer } from "@/lib/api";
import { byeCounts, dateSpan, heaviest, listNames } from "@/lib/byes";

const player = (rank: number, name: string, team: string, positions: string[]): ByePlayer =>
  ({ rank, player_id: `p${rank}`, name, team, positions, avg: 110 - rank });
const board: ByeBoard = {
  season: 2027, round: -1, top: 100, opening_round: [], doubles: [],
  rounds: [
    { round: 11, first_date: "2027-05-27", last_date: "2027-05-30", clubs: ["Footscray", "Sydney"],
      players: [player(1, "Bailey Smith", "Sydney", ["MID", "FWD"]), player(4, "Ed Richards", "Footscray", ["MID"])] },
    { round: 12, first_date: "2027-06-03", last_date: "2027-06-06", clubs: ["Geelong"], players: [] },
  ],
  clubs: [{ team: "Footscray", byes: [11] }, { team: "Sydney", byes: [2, 11] }, { team: "Geelong", byes: [] }],
};

test("counts: a player with two positions counts at both; the heaviest per column", () => {
  expect(byeCounts(board.rounds[0].players)).toEqual([2, 0, 2, 0, 1]);
  expect(heaviest(board.rounds)).toEqual([2, 0, 2, 0, 1]);
  expect(heaviest([])).toEqual([]);
});

test("dates and names as printed", () => {
  expect(dateSpan("2027-05-27", "2027-05-30")).toBe("27–30 May");
  expect(dateSpan("2024-05-30", "2024-06-02")).toBe("30 May–2 Jun");
  expect(dateSpan("2024-05-30", "2024-05-30")).toBe("30 May");
  expect([listNames(["A"]), listNames(["A", "B"]), listNames(["A", "B", "C"])]).toEqual(["A", "A and B", "A, B and C"]);
});

test("a round opens the players who miss it, and only one is open at a time", () => {
  render(<ByeRoundsTable board={board} />);
  const [first, second] = screen.getAllByRole("button");
  expect(first).toHaveAttribute("aria-expanded", "false");
  expect(screen.getByRole("cell", { name: /Western Bulldogs/ })).toBeInTheDocument();
  fireEvent.click(first);
  expect(screen.getByText("Bailey Smith")).toBeInTheDocument();
  fireEvent.click(second);
  expect(screen.queryByText("Bailey Smith")).toBeNull();
  expect(screen.getByText("None of the top players are off.")).toBeInTheDocument();
  fireEvent.click(second);
  expect(second).toHaveAttribute("aria-expanded", "false");
});

test("clubs run A-Z by the name shown, with every bye", () => {
  render(<ByeClubsTable clubs={board.clubs} season={2027} />);
  const rows = within(screen.getByRole("table")).getAllByRole("rowheader");
  expect(rows.map((r) => r.textContent)).toEqual(["GEEGeelong Cats", "SYDSydney Swans", "WBDWestern Bulldogs"]);
  expect(rows[1].closest("tr")).toHaveTextContent("R2, R11");
  expect(rows[0].closest("tr")).toHaveTextContent("None");
});
