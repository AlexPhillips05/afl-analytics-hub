import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";

import { RatingsView } from "@/components/ratings-view";
import { PAD } from "@/components/club-line-chart";
import type { RatingHistory, RatingTeam } from "@/lib/api";
import { linear, slotX, yAxis } from "@/lib/rating-chart";

// jsdom has no layout: report an 800 x 420 chart.
beforeAll(() => {
  class FixedWidth {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe() {
      this.callback([{ contentRect: { width: 800, height: 420 } } as ResizeObserverEntry], this as unknown as ResizeObserver);
    }
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", FixedWidth);
});
beforeEach(() => localStorage.clear());

const club = (team: string, start: number, end: number): RatingTeam => ({
  team, rating: end,
  points: [
    { slot: "start", rating: start, change: 0, bye: false, game: null },
    { slot: "R1", rating: end, change: end - start, bye: false,
      game: { opponent: "Geelong", venue: "M.C.G.", score_for: 90, score_against: 80, date: "2026-03-20" } },
  ],
});

const HISTORY: RatingHistory = {
  season: 2026, as_of: "2026-03-20", points_per_elo: 0.128,
  slots: [{ key: "start", label: "Start" }, { key: "R1", label: "1" }],
  teams: [club("Sydney", 1600, 1617.3), club("Geelong", 1560, 1550), club("Carlton", 1500, 1510),
          club("West Coast", 1250, 1213.5)],
};

const pressed = () =>
  screen.getAllByRole("button").filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.club);
const selectedLines = (chart: HTMLElement) =>
  Array.from(chart.querySelectorAll('path[data-selected="true"]')).map((p) => p.getAttribute("data-club"));

test("every club is picked at first, in the list and on the chart", () => {
  render(<RatingsView history={HISTORY} />);

  const chart = screen.getByRole("img", { name: /^Ratings by round, 2026/ });
  expect(chart).toHaveAccessibleName(/Highest: Sydney Swans \+15\.0\. Lowest: West Coast Eagles −36\.7/);
  expect(pressed()).toEqual(["Sydney", "Geelong", "Carlton", "West Coast"]);
  // Drawn highest rated first, so the draw-in staggers down the ladder.
  expect(selectedLines(chart)).toEqual(["Sydney", "Geelong", "Carlton", "West Coast"]);
});

test("tapping a club in the list removes its line; tapping again brings it back", async () => {
  const user = userEvent.setup();
  render(<RatingsView history={HISTORY} />);
  const chart = screen.getByRole("img", { name: /^Ratings by round/ });

  await user.click(screen.getByRole("button", { name: /West Coast Eagles/ }));
  expect(selectedLines(chart)).not.toContain("West Coast");
  expect(pressed()).toEqual(["Sydney", "Geelong", "Carlton"]);
  await user.click(screen.getByRole("button", { name: /West Coast Eagles/ }));
  expect(selectedLines(chart)).toContain("West Coast");
  expect(pressed()).toEqual(["Sydney", "Geelong", "Carlton", "West Coast"]);
});

test("Clear all removes every line; Show all picks every club again", async () => {
  const user = userEvent.setup();
  render(<RatingsView history={HISTORY} />);
  const chart = screen.getByRole("img", { name: /^Ratings by round/ });

  await user.click(screen.getByRole("button", { name: "Clear all" }));
  expect(pressed()).toEqual([]);
  expect(selectedLines(chart)).toHaveLength(0);

  await user.click(screen.getByRole("button", { name: "Show all" }));
  expect(pressed()).toEqual(["Sydney", "Geelong", "Carlton", "West Coast"]);
  expect(selectedLines(chart)).toHaveLength(4);
  expect(screen.getByRole("button", { name: "Clear all" })).toBeInTheDocument();
});

test("pressing a column heading sorts the list by it, largest first, then smallest first", async () => {
  const user = userEvent.setup();
  render(<RatingsView history={HISTORY} />);
  const order = () => screen.getAllByRole("button").filter((b) => b.dataset.club).map((b) => b.dataset.club);

  expect(order()).toEqual(["Sydney", "Geelong", "Carlton", "West Coast"]);   // by rating, highest first
  await user.click(screen.getByRole("button", { name: /^Sort by season/ }));
  expect(order()).toEqual(["Sydney", "Carlton", "Geelong", "West Coast"]);   // +17.3, +10, −10, −36.5
  await user.click(screen.getByRole("button", { name: /^Sort by season/ }));
  expect(order()).toEqual(["West Coast", "Geelong", "Carlton", "Sydney"]);
  expect(screen.getByRole("button", { name: /^Sort by season/ })).toHaveAccessibleName(/smallest first/);
  // Rank stays the club's rating rank whatever the order.
  expect(screen.getByRole("button", { name: /West Coast Eagles/ })).toHaveTextContent(/^4/);
});

test("each club's change since the start of the season", () => {
  render(<RatingsView history={HISTORY} />);

  // West Coast: 1250 at the start, 1213.5 now: −36.5 Elo x 0.128 = −4.7 points.
  const westCoast = screen.getByRole("button", { name: /West Coast Eagles/ });
  expect(westCoast.querySelectorAll('[data-change="▼ −4.7"]')).toHaveLength(2);   // last 3 and season (one game so far)
});

test("the list shows points vs average, or Elo when chosen", () => {
  render(<RatingsView history={HISTORY} />);
  const sydney = screen.getByRole("button", { name: /Sydney Swans/ });
  expect(within(sydney).getByText("+15.0")).toBeInTheDocument();
  // 17.3 Elo x 0.128, in last 3 and season: the arrow green, the amount in ink.
  const changes = [...sydney.querySelectorAll('[data-change="▲ +2.2"]')];
  expect(changes).toHaveLength(2);
  for (const change of changes) {
    expect(change).toHaveClass("text-ink");
    expect(within(change as HTMLElement).getByText("▲")).toHaveClass("text-up");
  }
});

test("Elo when saved", () => {
  localStorage.setItem("rating-scale", "elo");
  render(<RatingsView history={HISTORY} />);

  expect(within(screen.getByRole("button", { name: /Sydney Swans/ })).getByText("1617")).toBeInTheDocument();
});

test("pointing at a point shows its tooltip; pointing far from every point clears it", () => {
  if (typeof PointerEvent === "undefined") {
    vi.stubGlobal("PointerEvent", class extends MouseEvent {});
  }
  render(<RatingsView history={HISTORY} />);
  const chart = screen.getByRole("img", { name: /^Ratings by round/ });
  // Sydney's round 1 point: the last of two slots, with the same geometry as the chart (jsdom boxes sit at 0, 0).
  const ratings = HISTORY.teams.flatMap((t) => t.points.map((p) => p.rating));
  const axis = yAxis(Math.min(...ratings), Math.max(...ratings), "points", HISTORY.points_per_elo);
  const px = slotX(1, 2, PAD.left, 800 - PAD.right);
  const py = linear(axis.min, axis.max, 420 - PAD.bottom, PAD.top)(1617.3);

  fireEvent.pointerMove(chart, { clientX: px, clientY: py });
  expect(screen.getByText("Sydney Swans", { selector: "p" })).toBeInTheDocument();
  expect(screen.getByText(/Win vs Geelong Cats/)).toBeInTheDocument();

  fireEvent.pointerMove(chart, { clientX: PAD.left + 300, clientY: 5 });
  expect(screen.queryByText(/Win vs Geelong Cats/)).toBeNull();
});

// A club's point on the 800 x 420 test chart, with the chart's own geometry (jsdom boxes sit at 0, 0).
function pointOf(rating: number, slot: number) {
  if (typeof PointerEvent === "undefined") vi.stubGlobal("PointerEvent", class extends MouseEvent {});
  const ratings = HISTORY.teams.flatMap((t) => t.points.map((p) => p.rating));
  const axis = yAxis(Math.min(...ratings), Math.max(...ratings), "points", HISTORY.points_per_elo);
  return {
    clientX: slotX(slot, 2, PAD.left, 800 - PAD.right),
    clientY: linear(axis.min, axis.max, 420 - PAD.bottom, PAD.top)(rating),
  };
}

test("hovering a picked line lifts a copy on top: the line itself stays put, so it doesn't redraw", () => {
  render(<RatingsView history={HISTORY} />);
  const chart = screen.getByRole("img", { name: /^Ratings by round/ });
  const sydney = chart.querySelector('path[data-club="Sydney"][data-selected="true"]');
  const carlton = chart.querySelector('path[data-club="Carlton"][data-selected="true"]');

  const before = selectedLines(chart);
  fireEvent.pointerMove(chart, pointOf(1617.3, 1));
  // Reordering would move the node in the DOM, which restarts its draw-in animation.
  expect(selectedLines(chart)).toEqual(before);
  expect(chart.querySelector('path[data-club="Sydney"][data-selected="true"]')).toBe(sydney);
  expect(chart.querySelector('path[data-club="Carlton"][data-selected="true"]')).toBe(carlton);
  expect(chart.querySelector('path[data-hover="Sydney"]')).not.toBeNull();
  expect(selectedLines(chart)).toHaveLength(4);

  fireEvent.pointerMove(chart, { clientX: PAD.left + 300, clientY: 5 });
  expect(chart.querySelector("path[data-hover]")).toBeNull();
});

test("clicking a line picks or unpicks its club", () => {
  render(<RatingsView history={HISTORY} />);
  const chart = screen.getByRole("img", { name: /^Ratings by round/ });
  const westCoast = pointOf(1213.5, 1);

  fireEvent.pointerDown(chart, { ...westCoast, pointerType: "mouse" });
  fireEvent.pointerUp(chart, { ...westCoast, pointerType: "mouse" });
  expect(pressed()).not.toContain("West Coast");

  fireEvent.pointerDown(chart, { ...westCoast, pointerType: "mouse" });
  fireEvent.pointerUp(chart, { ...westCoast, pointerType: "mouse" });
  expect(pressed()).toContain("West Coast");
});

test("on a phone the first tap on a line shows its details; a second tap unpicks (or picks) it", () => {
  render(<RatingsView history={HISTORY} />);
  const chart = screen.getByRole("img", { name: /^Ratings by round/ });
  const westCoast = pointOf(1213.5, 1);
  const tap = () => {
    fireEvent.pointerDown(chart, { ...westCoast, pointerType: "touch" });
    fireEvent.pointerUp(chart, { ...westCoast, pointerType: "touch" });
  };

  tap();
  expect(screen.getByText("West Coast Eagles", { selector: "p" })).toBeInTheDocument();
  expect(pressed()).toContain("West Coast");
  tap();
  expect(pressed()).not.toContain("West Coast");
});

test("hovering a club's row lights up its line, without the details; moving off clears it", () => {
  render(<RatingsView history={HISTORY} />);
  const chart = screen.getByRole("img", { name: /^Ratings by round/ });
  const row = screen.getByRole("button", { name: /West Coast Eagles/ });

  fireEvent.pointerEnter(row);
  expect(chart.querySelector('path[data-hover="West Coast"]')).not.toBeNull();
  // The other picked lines step back so the pointed-at one stands out among 18.
  expect(chart.querySelector("[data-picked-lines]")).toHaveAttribute("data-dimmed", "true");
  expect(screen.queryByText("West Coast Eagles", { selector: "p" })).toBeNull();   // no tooltip
  fireEvent.pointerLeave(row);
  expect(chart.querySelector("path[data-hover]")).toBeNull();
  expect(chart.querySelector("[data-picked-lines]")).not.toHaveAttribute("data-dimmed");

  fireEvent.focus(row);   // keyboard: focusing a row does the same
  expect(chart.querySelector('path[data-hover="West Coast"]')).not.toBeNull();
});

test("hovering a line highlights its club's row, as hovering the row does", () => {
  render(<RatingsView history={HISTORY} />);
  const chart = screen.getByRole("img", { name: /^Ratings by round/ });

  fireEvent.pointerMove(chart, pointOf(1617.3, 1));
  expect(screen.getByRole("button", { name: /Sydney Swans/ })).toHaveAttribute("data-hovered", "true");
  expect(screen.getByRole("button", { name: /Geelong Cats/ })).not.toHaveAttribute("data-hovered");
});

test("the hovered point and the tooltip's rating chip: fluoro with an ink edge in both modes (it holds on any line)", () => {
  render(<RatingsView history={HISTORY} />);
  const chart = screen.getByRole("img", { name: /^Ratings by round/ });

  fireEvent.pointerMove(chart, pointOf(1617.3, 1));
  expect(chart.querySelector("circle")).toHaveAttribute("stroke", "var(--marker-ink)");
  const chip = screen.getByText("+15.0", { selector: "p span" });
  expect(chip).toHaveClass("bg-marker");
  expect(chip).toHaveClass("marker-edge");
});

test("the average line is labelled in ink, not fluoro: its value and \"Avg\"", () => {
  render(<RatingsView history={HISTORY} />);

  const labels = [...document.querySelectorAll("[data-average]")];
  expect(labels.map((c) => c.textContent)).toEqual(["0", "Avg"]);
  for (const label of labels) {
    expect(label).toHaveClass("text-ink");
    expect(label.className).not.toContain("marker");
  }
});

test("only the top-rated club's rating sits on fluoro, wherever a sort puts its row", async () => {
  render(<RatingsView history={HISTORY} />);
  const chips = () => [...document.querySelectorAll("[data-top-rating]")];
  expect(chips().map((c) => c.closest("button")?.dataset.club)).toEqual(["Sydney"]);
  expect(chips()[0]).toHaveClass("bg-marker", "marker-edge", "text-marker-ink");
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: /^Sort by season/ }));
  await user.click(screen.getByRole("button", { name: /^Sort by season/ }));   // smallest first: Sydney last
  expect(chips().map((c) => c.closest("button")?.dataset.club)).toEqual(["Sydney"]);
});

test("the average label follows the units: 1500 in Elo", () => {
  localStorage.setItem("rating-scale", "elo");
  render(<RatingsView history={HISTORY} />);

  expect([...document.querySelectorAll("[data-average]")].map((c) => c.textContent)).toEqual(["1500", "Avg"]);
});

test("the axes are titled: rounds along the bottom, the rating in the chosen units up the side", () => {
  const { unmount } = render(<RatingsView history={HISTORY} />);
  expect([...document.querySelectorAll("[data-axis-title]")].map((t) => t.textContent)).toEqual(
    ["Round", "Rating (points vs average)"]);
  unmount();

  localStorage.setItem("rating-scale", "elo");
  render(<RatingsView history={HISTORY} />);
  expect([...document.querySelectorAll("[data-axis-title]")].map((t) => t.textContent)).toEqual(["Round", "Rating (Elo)"]);
});

test("a picked row's colour bar takes the club swatch's edge: none in light mode, a faint one in dark", () => {
  render(<RatingsView history={HISTORY} />);

  const bar = screen.getByRole("button", { name: /Sydney Swans/ }).lastElementChild as HTMLElement;
  expect(bar.style.background).not.toBe("");
  expect(bar.style.boxShadow).toContain("var(--field-edge)");
  expect(bar.style.boxShadow).not.toContain("var(--ink)");
  // Outside the bar, not inset: an inset edge ate 1px each side, so dark clubs' bars looked thinner than bright ones.
  expect(bar.style.boxShadow).not.toContain("inset");
});

test("picked lines: round ends and corners over --line-edge (the ground in light mode, a faint light edge in dark)", () => {
  render(<RatingsView history={HISTORY} />);
  const chart = screen.getByRole("img", { name: /^Ratings by round/ });
  const edgeOf = (club: string) =>
    chart.querySelector(`path[data-club="${club}"][data-selected="true"]`)!.previousElementSibling!;

  expect(edgeOf("Sydney")).toHaveAttribute("stroke", "var(--line-edge)");
  expect(edgeOf("Geelong")).toHaveAttribute("stroke", "var(--line-edge)");   // every club alike
  const line = chart.querySelector('path[data-club="Sydney"][data-selected="true"]')!;
  for (const path of [line, edgeOf("Sydney")]) {
    expect(path).toHaveAttribute("stroke-linecap", "round");
    expect(path).toHaveAttribute("stroke-linejoin", "round");
  }
});

test("each club line carries its colour for the dark-mode boost (club-line, --club), with the true colour as fallback", () => {
  render(<RatingsView history={HISTORY} />);
  const chart = screen.getByRole("img", { name: /^Ratings by round/ });
  const sydney = chart.querySelector('path[data-club="Sydney"][data-selected="true"]') as SVGPathElement;

  expect(sydney).toHaveClass("club-line");
  expect(sydney.style.getPropertyValue("--club")).toBe("#E1251A");
  expect(sydney).toHaveAttribute("stroke", "#E1251A");
});

test("a pre-season history lists the carried-over ratings and shows a note in place of the chart", () => {
  const start = (name: string, rating: number) => ({
    team: name, rating, points: [{ slot: "start", rating, change: 0, bye: false, game: null }],
  });
  const pre: RatingHistory = {
    season: 2027, as_of: null, points_per_elo: 0.128, slots: [{ key: "start", label: "Start" }],
    teams: [start("Sydney", 1640), start("Geelong", 1500)],
  };
  render(<RatingsView history={pre} />);
  expect(screen.getByText("No games yet")).toBeTruthy();
  expect(pressed()).toEqual(["Sydney", "Geelong"]);
});
