import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { RecordBar } from "@/components/record-bar";
import { BACKTEST_2026 } from "@/lib/samples";

const round = (n: number, correct: number) => ({
  round_number: n, round_name: `Round ${n}`, games: 9, tips_correct: correct, tip_accuracy: correct / 9,
  bits_per_game: null, mae: null,
});
const schedule = (n: number) => Array.from({ length: n }, (_, i) => ({ round_number: i + 1, round_name: `Round ${i + 1}` }));

test("shows the season's record, labelled as a backtest, with a link to the definitions", () => {
  render(<RecordBar accuracy={BACKTEST_2026} />);

  const bar = screen.getByRole("region", { name: "2026 season · backtest" });
  expect(bar).toHaveTextContent("157/218");
  expect(bar).toHaveTextContent("72.0%");
  expect(bar).toHaveTextContent("25.8");
  expect(bar).toHaveTextContent("0.216");
  expect(screen.getByRole("link", { name: "How we measure" })).toHaveAttribute("href", "/about#how-we-measure");
  expect(screen.queryByRole("img")).toBeNull(); // no rounds and no schedule: no strip
});

test("shows total bits as well as bits per game", () => {
  render(<RecordBar accuracy={BACKTEST_2026} />);

  expect(screen.getByText("Total bits").previousElementSibling).toHaveTextContent("47.2"); // 0.2164 x 218
  expect(screen.getByText("Bits per game").previousElementSibling).toHaveTextContent("0.216");
});

test("the round strip has a slot for every round of the season, played or not", () => {
  render(
    <RecordBar
      accuracy={{ ...BACKTEST_2026, season: 2027, source: "live", rounds: [round(1, 6), round(2, 9)] }}
      schedule={schedule(24)}
    />,
  );

  expect(screen.getByRole("region", { name: "2027 season · live tips" })).toBeInTheDocument();
  const strip = screen.getByRole("img", { name: "Tips correct by round: 2 of 24 rounds played; best 100.0%, worst 66.7%" });
  expect(strip.children).toHaveLength(24);
  expect(strip.children[0]).toHaveAttribute("title", "Round 1: 6 of 9");
  expect(strip.children[2]).toHaveAttribute("title", "Round 3: to come");
  expect(screen.getByText("Correct by round")).toBeInTheDocument();
});

test("one round played still shows the strip, with the rest of the season to come", () => {
  render(
    <RecordBar accuracy={{ ...BACKTEST_2026, season: 2027, source: "live", rounds: [round(1, 7)] }} schedule={schedule(3)} />,
  );

  expect(screen.getByRole("img", { name: "Tips correct by round: 1 of 3 rounds played; best 77.8%, worst 77.8%" }))
    .toBeInTheDocument();
});
