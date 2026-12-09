import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { RecordBar } from "@/components/record-bar";
import { BACKTEST_2026 } from "@/lib/samples";

test("shows the season's record, labelled as a backtest, with a link to the definitions", () => {
  render(<RecordBar accuracy={BACKTEST_2026} />);

  const bar = screen.getByRole("region", { name: "2026 season · backtest" });
  expect(bar).toHaveTextContent("157/218");
  expect(bar).toHaveTextContent("72.0%");
  expect(bar).toHaveTextContent("25.8");
  expect(bar).toHaveTextContent("0.216");
  expect(screen.getByRole("link", { name: "How we measure" })).toHaveAttribute("href", "/about#how-we-measure");
  expect(screen.queryByRole("img")).toBeNull(); // no rounds, no strip
});

test("a live season is labelled as live tips, with a round-by-round strip", () => {
  const round = (n: number, correct: number) => ({
    round_number: n, round_name: `Round ${n}`, games: 9, tips_correct: correct, tip_accuracy: correct / 9,
    bits_per_game: null, mae: null,
  });
  render(<RecordBar accuracy={{ ...BACKTEST_2026, season: 2027, source: "live", rounds: [round(1, 6), round(2, 9)] }} />);

  expect(screen.getByRole("region", { name: "2027 season · live tips" })).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "Tips correct by round, 2 rounds: best 100.0%, worst 66.7%" })).toBeInTheDocument();
});
