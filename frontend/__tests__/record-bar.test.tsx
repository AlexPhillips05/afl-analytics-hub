import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test } from "vitest";

import { RecordBar } from "@/components/record-bar";
import { BACKTEST_2026 } from "@/lib/samples";

beforeEach(() => localStorage.clear());

const round = (n: number, correct: number) => ({
  round_number: n, round_name: `Round ${n}`, games: 9, tips_correct: correct, tip_accuracy: correct / 9,
  bits_per_game: null, mae: null, market: null,
});
const schedule = (n: number) => Array.from({ length: n }, (_, i) => ({ round_number: i + 1, round_name: `Round ${i + 1}` }));

test("shows the season's record, labelled as a backtest, with a link to the definitions", () => {
  render(<RecordBar accuracy={BACKTEST_2026} />);

  const bar = screen.getByRole("region", { name: "2026 season · Backtest" });
  expect(bar).toHaveTextContent("157/218");
  expect(bar).toHaveTextContent("72.0%");
  expect(bar).toHaveTextContent("25.8");
  expect(bar).toHaveTextContent("0.216");
  for (const link of screen.getAllByRole("link", { name: "How we measure" })) {
    expect(link).toHaveAttribute("href", "/about#how-we-measure");
  }
  expect(screen.queryByRole("img")).toBeNull(); // no rounds and no schedule: no strip
});

test("shows total bits as well as bits per game", () => {
  render(<RecordBar accuracy={BACKTEST_2026} />);

  expect(screen.getByText("Total bits").previousElementSibling).toHaveTextContent("47.18"); // 0.2164 x 218
  expect(screen.getByText("Bits per game").previousElementSibling).toHaveTextContent("0.216");
});

test("the round strip has a slot for every round of the season, played or not", () => {
  render(
    <RecordBar
      accuracy={{ ...BACKTEST_2026, season: 2027, source: "live", rounds: [round(1, 6), round(2, 9)] }}
      schedule={schedule(24)}
    />,
  );

  expect(screen.getByRole("region", { name: "2027 season · Live tips" })).toBeInTheDocument();
  const strip = screen.getByRole("img", { name: "Tips correct by round: 2 of 24 rounds played; best 100.0%, worst 66.7%" });
  expect(strip.children).toHaveLength(24);
  expect(strip.children[0]).toHaveAttribute("title", "Round 1: 6 of 9");
  expect(strip.children[2]).toHaveAttribute("title", "Round 3: to come");
  // The caption may break before "by round" (a nested span), so match the whole text.
  expect(screen.getByText((_, el) => el?.tagName === "SPAN" && el.textContent === "Correct by round" && el.children.length === 1)).toBeInTheDocument();
});

test("one round played still shows the strip, with the rest of the season to come", () => {
  render(
    <RecordBar accuracy={{ ...BACKTEST_2026, season: 2027, source: "live", rounds: [round(1, 7)] }} schedule={schedule(3)} />,
  );

  expect(screen.getByRole("img", { name: "Tips correct by round: 1 of 3 rounds played; best 77.8%, worst 77.8%" }))
    .toBeInTheDocument();
});

// The bar renders two placements of the toggle (below 1440px and from 1440px; CSS shows one), so the DOM has two.
test("the bookmakers' record is hidden until its button is pressed, then sits beside ours; the choice is kept", async () => {
  const market = { games: 218, tips_correct: 162, tip_accuracy: 162 / 218, bits_per_game: 0.2459, mae: 24.96 };
  const { unmount } = render(<RecordBar accuracy={{ ...BACKTEST_2026, market }} />);

  const buttons = screen.getAllByRole("button", { name: /Bookmakers/ });
  expect(buttons).toHaveLength(2);
  expect(buttons.map((b) => b.getAttribute("aria-expanded"))).toEqual(["false", "false"]);
  // Closed: the figures are out of the page (they are mounted to open, and removed once the close has animated).
  expect(screen.queryByRole("group", { name: "Bookmakers" })).toBeNull();
  expect(screen.queryByText("162/218")).toBeNull();
  await userEvent.setup().click(buttons[1]);

  expect(screen.getAllByRole("button", { name: /Bookmakers/ }).map((b) => b.getAttribute("aria-expanded")))
    .toEqual(["true", "true"]);                                   // both placements follow one choice
  // The figures mount a frame after the press (then fade and grow in): wait for them before checking them.
  await screen.findAllByText("162/218");
  for (const figure of screen.getAllByText("162/218")) expect(figure.closest("[aria-hidden='true']")).toBeNull();
  const group = screen.getAllByRole("group", { name: "Bookmakers" })[0];
  expect(group).toHaveTextContent("162/218");
  expect(group).toHaveTextContent("74.3%");    // 162 / 218
  expect(group).toHaveTextContent("24.96");     // MAE
  expect(group).toHaveTextContent("53.61");     // total bits: 0.2459 x 218
  expect(group).toHaveTextContent("0.246");    // bits per game: the same five figures as ours
  expect(screen.getByText("157/218")).toBeInTheDocument();    // ours unchanged
  expect(localStorage.getItem("btp-record-bookmakers")).toBe("show");

  unmount();
  render(<RecordBar accuracy={{ ...BACKTEST_2026, market }} />);    // remembered on the next visit
  await screen.findAllByText("162/218");
  expect(screen.getAllByRole("group", { name: "Bookmakers" })[0]).toHaveTextContent("162/218");
});

test("no bookmakers group without a market record", () => {
  render(<RecordBar accuracy={BACKTEST_2026} />);
  expect(screen.queryByRole("group", { name: "Bookmakers" })).toBeNull();
  expect(screen.queryByRole("button", { name: /Bookmakers/ })).toBeNull();
});

test("with Bookmakers open, a strip shows who was right where the tips differed", async () => {
  const differed = (games: number, ours: number, market: number, draws = 0) => ({ games, ours, market, draws });
  const rounds = [{ ...round(1, 6), disagreed: differed(3, 2, 1) }, { ...round(2, 9), disagreed: differed(0, 0, 0) },
                  { ...round(3, 5), disagreed: differed(1, 0, 0, 1) }];
  render(<RecordBar accuracy={{ ...BACKTEST_2026, rounds, market: BACKTEST_2026, disagreed: differed(4, 2, 1, 1) }}
                    schedule={schedule(4)} />);
  const name = "Where our tips differed from the bookmakers': us 2, them 1, 1 draw";
  expect(screen.queryByRole("img", { name })).toBeNull();

  await userEvent.click(screen.getAllByRole("button", { name: /Bookmakers/ })[0]);

  const strip = (await screen.findAllByRole("img", { name }))[0];
  expect([...strip.children].map((c) => c.getAttribute("title"))).toEqual([
    "Round 1: 3 different tips, 2 to us, 1 to the bookmakers", "Round 2: no different tips",
    "Round 3: 1 different tip, 1 draw", "Round 4: to come"]);
});
