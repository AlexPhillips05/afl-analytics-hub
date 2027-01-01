import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";

import { ChancesView } from "@/components/chances-view";
import type { LadderChances } from "@/lib/api";
import { chanceAxis, chanceColumns, chancesStatus, contenders, parseMeasure, rankBy } from "@/lib/chances";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const point = (round: number, premier: number, top4 = 0.5) => (
  { round, finals: 0.9, top4, last8: 0.8, last6: 0.7, prelim: 0.5, grand_final: 0.4, premier });
const CHANCES: LadderChances = {
  season: 2026, source: "backtest", finals_spots: 10, simulations: 10000, generated_at: "2027-01-01T00:00:00Z",
  slots: [{ round: -1, label: "Pre", name: "Pre-season" }, { round: 1, label: "1", name: "After Round 1" }],
  teams: [
    { team: "Sydney", points: [point(-1, 0.1), point(1, 0.3, 0.6)] },
    { team: "Geelong", points: [point(-1, 0.4), point(1, 0.2, 0.9)] },
    { team: "Carlton", points: [point(-1, 0.01), point(1, 0.0, 0.1)] },
  ],
};

// jsdom has no layout: give the chart a fixed size, as a browser would.
class FixedSize {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe() {
    this.callback([{ contentRect: { width: 800, height: 420 } } as ResizeObserverEntry], this as unknown as ResizeObserver);
  }
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", FixedSize);
  window.history.replaceState(null, "", "/ladder/chances?season=2026");
});

test("the measure falls back to the flag", () => {
  expect(parseMeasure("top4")).toBe("top4");
  expect(parseMeasure(["finals", "x"])).toBe("finals");
  expect(parseMeasure("first")).toBe("premier");
  expect(parseMeasure(undefined)).toBe("premier");
});

test("the last 8 is a stage of its own only with a Wildcard round", () => {
  expect(chanceColumns(10).map((c) => c.label)).toEqual(["Finals", "Top 4", "Last 8", "Last 6", "Prelim", "GF", "Flag"]);
  expect(chanceColumns(8).map((c) => c.label)).not.toContain("Last 8");
});

test("clubs rank by the latest point; the contenders by their best point of the season", () => {
  expect(rankBy(CHANCES.teams, "premier").map((t) => t.team)).toEqual(["Sydney", "Geelong", "Carlton"]);
  expect(rankBy(CHANCES.teams, "top4").map((t) => t.team)).toEqual(["Geelong", "Sydney", "Carlton"]);
  expect(rankBy(CHANCES.teams, "finals")[0].team).toBe("Sydney");      // level on finals: the flag decides
  expect(contenders(CHANCES.teams, 2)).toEqual(["Geelong", "Sydney"]);
});

test("the axis starts at 0% and ends at a round number, never past 100%", () => {
  expect(chanceAxis(0.34).ticks.map((t) => t.label)).toEqual(["0%", "10%", "20%", "30%", "40%"]);
  expect(chanceAxis(1).max).toBe(1);
  expect(chanceAxis(0).max).toBeGreaterThan(0);
  expect(chanceAxis(0.97).max).toBe(1);
});

test("the status chip follows the season", () => {
  const at = (label: string, name: string) => chancesStatus({ slots: [{ round: 1, label, name }] });
  expect(at("Pre", "Pre-season")).toBe("Pre-season");
  expect(at("12", "After Round 12")).toBe("After R12");
  expect(at("OR", "After the Opening Round")).toBe("After OR");
  expect(at("SF", "After the semi-finals")).toBe("After the semi-finals");
  expect(at("GF", "After the Grand Final")).toBe("Final");
});

test("switching the measure re-ranks the list and keeps it in the URL", async () => {
  render(<ChancesView chances={CHANCES} seasons={[2026]} initialMeasure="premier" intro={null} />);
  const clubs = () => screen.getAllByRole("rowheader").map((h) => within(h).getByRole("button").getAttribute("aria-label"));
  expect(clubs()[0]).toMatch(/^Sydney/);
  await userEvent.click(screen.getByRole("button", { name: "Top 4" }));
  expect(clubs()[0]).toMatch(/^Geelong/);
  expect(window.location.search).toBe("?season=2026&measure=top4");
  await userEvent.click(screen.getByRole("button", { name: "Premiers" }));
  expect(window.location.search).toBe("?season=2026");
});

test("one press on a club toggles its line once", async () => {
  render(<ChancesView chances={CHANCES} seasons={[2026]} initialMeasure="premier" intro={null} />);
  const button = screen.getByRole("button", { name: /^Carlton/ });
  expect(button).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(button);
  expect(button).toHaveAttribute("aria-pressed", "false");
});

test("before the season there is a note instead of a chart", () => {
  const pre = { ...CHANCES, slots: CHANCES.slots.slice(0, 1), teams: CHANCES.teams.map((t) => ({ ...t, points: t.points.slice(0, 1) })) };
  render(<ChancesView chances={pre} seasons={[2026]} initialMeasure="premier" intro={null} />);
  expect(screen.getByRole("heading", { name: "No games yet" })).toBeInTheDocument();
});
