import { render, screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { BrownlowGames } from "@/components/brownlow-games";
import type { BrownlowGame, BrownlowGames as Games, GamePlayerVotes } from "@/lib/api";
import { team } from "@/lib/teams";

const pv = (id: string, name: string, team: string, p3: number, expected: number,
  actual: number | null = null): GamePlayerVotes => ({
  player_id: id, name, team, p3, p2: 0.2, p1: 0.1, expected_votes: expected, actual_votes: actual, outside_top: false,
});

const game = (id: string, over: Partial<BrownlowGame> = {}): BrownlowGame => ({
  fixture_id: id, start_time: "2026-06-25T09:30:00Z", home_team: "Brisbane Lions", away_team: "Sydney",
  home_score: 126, away_score: 83, home_win_prob: 0.62, players: [
    pv(`${id}a`, "Will Ashcroft", "Brisbane Lions", 0.2, 1.74, 2),
    pv(`${id}b`, "Chad Warner", "Sydney", 0.67, 2.59, 3),
    pv(`${id}c`, "Zac Bailey", "Brisbane Lions", 0.03, 0.47, 0),
  ], ...over,
});

const data = (games: BrownlowGame[], counted = true): Games =>
  ({ season: 2026, round: 16, source: "backtest", counted, games });

describe("BrownlowGames", () => {
  test("headings and the note when the games round differs from the as-of round", () => {
    const { rerender } = render(<BrownlowGames data={data([game("G1")])} asOf={16} />);
    expect(screen.getByRole("heading", { name: "Round 16 games" })).toBeInTheDocument();
    expect(screen.queryByText(/as of/i)).toBeNull();
    rerender(<BrownlowGames data={{ ...data([game("G1")]), round: 0 }} asOf={5} />);
    expect(screen.getByRole("heading", { name: "Opening Round games" })).toBeInTheDocument();
    expect(screen.getByText(/as of Round 5/i)).toBeInTheDocument();
  });

  test("each game has a targetable id and keeps the games in the order given", () => {
    const { container } = render(<BrownlowGames data={data([game("G1"), game("G2")])} asOf={16} />);
    const ids = [...container.querySelectorAll("article")].map((a) => a.id);
    expect(ids).toEqual(["game-G1", "game-G2"]);
  });

  test("orders players by expected votes; fluoro only on each game's likeliest 3-vote player", () => {
    const { container } = render(<BrownlowGames data={data([game("G1"), game("G2")])} asOf={16} />);
    const first = container.querySelector("#game-G1") as HTMLElement;
    const names = within(first).getAllByRole("listitem").map((li) => li.textContent);
    expect(names[0]).toContain("Chad Warner");
    expect(names[2]).toContain("Zac Bailey");
    expect(first.querySelectorAll("ol .bg-marker")).toHaveLength(1);
    expect(container.querySelectorAll("ol .bg-marker")).toHaveLength(2);
    const li = within(first).getByText("Chad Warner").closest("li") as HTMLElement;
    expect(li.querySelector(".bg-marker")).not.toBeNull();
  });

  test("the fluoro block follows the 3-vote chance, not the expected votes", () => {
    const g = game("G1", { players: [
      pv("a", "High Expected", "Sydney", 0.3, 2.4), pv("b", "Likeliest Three", "Sydney", 0.5, 2.0),
    ] });
    render(<BrownlowGames data={data([g])} asOf={16} />);
    const li = screen.getByText("Likeliest Three").closest("li") as HTMLElement;
    expect(li.querySelector(".bg-marker")).not.toBeNull();
    expect((screen.getByText("High Expected").closest("li") as HTMLElement).querySelector(".bg-marker")).toBeNull();
  });

  test("actual votes only when the season is counted", () => {
    const { rerender } = render(<BrownlowGames data={data([game("G1")], true)} asOf={16} />);
    expect(screen.getAllByLabelText(/^Actual votes/)).toHaveLength(3);
    expect(screen.getByLabelText("Actual votes 3")).toBeInTheDocument();
    rerender(<BrownlowGames data={data([game("G1")], false)} asOf={16} />);
    expect(screen.queryAllByLabelText(/^Actual votes/)).toHaveLength(0);
  });

  test("a game without estimates says so, and shows no score before it is played", () => {
    const g = game("G9", { players: [], home_score: null, away_score: null });
    render(<BrownlowGames data={data([g])} asOf={16} />);
    expect(screen.getByText("Votes estimated once the coaches votes are in")).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  });

  test("the band sizes each club's field by the stored tip; the result is stated in words beside the tip", () => {
    render(<BrownlowGames data={data([game("G1")])} asOf={16} />);
    expect(screen.getByRole("img", { name: "Brisbane Lions 62%, Sydney Swans 38%" })).toBeInTheDocument();
    expect(screen.getByText("BRI won 126–83")).toBeInTheDocument();
    expect(screen.getByText(/Tip BRI 62%/)).toBeInTheDocument();
    expect(screen.getByText("Correct tip")).toBeInTheDocument();
  });

  test("an upset names the winner, not the tipped club", () => {
    render(<BrownlowGames data={data([game("G1", { home_score: 70, away_score: 91 })])} asOf={16} />);
    expect(screen.getByText("SYD won 70–91")).toBeInTheDocument();
    expect(screen.getByText(/Tip BRI 62%/)).toBeInTheDocument();
    expect(screen.getByText("Wrong tip")).toBeInTheDocument();
  });

  test("without a stored tip, a plain score line and no fields", () => {
    const { container } = render(<BrownlowGames data={data([game("G1", { home_win_prob: null })])} asOf={16} />);
    expect(screen.queryByRole("img")).toBeNull();
    const line = container.querySelector("[data-score-line]") as HTMLElement;
    expect(line).toHaveTextContent("Brisbane Lions126 – 83Sydney Swans");
  });

  test("a club whose short name is its code shows it once", () => {
    render(<BrownlowGames data={data([game("G1", { home_team: "GWS" })])} asOf={16} />);
    const band = screen.getByRole("img", { name: /^GWS Giants/ });
    expect(band.textContent?.match(/GWS/g)).toHaveLength(2); // the code, and its step-out copy
    expect(band).toHaveTextContent("Giants"); // the name, not the code a third time
  });

  test("column heads name the numbers once per grid column, Actual only once counted", () => {
    const { container, rerender } = render(<BrownlowGames data={data([game("G1"), game("G2")])} asOf={16} />);
    expect(screen.getAllByText("Expected")).toHaveLength(2);
    expect(screen.getAllByText("Actual")).toHaveLength(2);
    expect(container.textContent).not.toMatch(/Each player/);
    rerender(<BrownlowGames data={data([game("G1")], false)} asOf={16} />);
    expect(screen.getAllByText("Expected")).toHaveLength(1);
    expect(screen.queryByText("Actual")).toBeNull();
  });

  test("an empty round says there are no games", () => {
    render(<BrownlowGames data={data([])} asOf={16} />);
    expect(screen.getByText(/No games/i)).toBeInTheDocument();
  });

  test("players who polled outside the top follow a dashed rule labelled Also polled, without fluoro", () => {
    const extra = { ...pv("x", "Late Polled", "Sydney", 0.9, 0.1, 1), outside_top: true };
    const g = game("G1", { players: [...game("G1").players, extra] });
    const { container } = render(<BrownlowGames data={data([g])} asOf={16} />);
    const items = within(container.querySelector("#game-G1") as HTMLElement).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringContaining("Chad Warner"), expect.stringContaining("Will Ashcroft"),
      expect.stringContaining("Zac Bailey"), expect.stringContaining("Also polled"),
    ]);
    const last = items[3];
    expect(last.className).toContain("border-dashed");
    expect(within(last).getByText("Late Polled")).toBeInTheDocument();
    expect(last.querySelector(".bg-marker")).toBeNull();
    expect(within(last).getByLabelText("Actual votes 1")).toBeInTheDocument();
  });

  test("the picked player's row is highlighted (ink, never fluoro), in his game only", () => {
    const { container } = render(<BrownlowGames data={data([game("G1"), game("G2")])} asOf={16} picked="G1c" />);
    const row = within(container.querySelector("#game-G1") as HTMLElement).getByText("Zac Bailey").closest("li")!;
    expect(row).toHaveAttribute("aria-current", "true");
    expect(row.className).not.toContain("marker");
    expect(container.querySelectorAll("[aria-current]")).toHaveLength(1);
  });

  test("a picked player outside the top who did not poll follows under 'Outside the top 3'", () => {
    const picked = { ...pv("x", "Quiet Game", "Sydney", 0.01, 0.05, 0), outside_top: true };
    const polled = { ...pv("y", "Late Polled", "Sydney", 0.9, 0.1, 1), outside_top: true };
    const g = game("G1", { players: [...game("G1").players, polled, picked] });
    const { container } = render(<BrownlowGames data={data([g])} asOf={16} picked="x" />);
    const items = within(container.querySelector("#game-G1") as HTMLElement).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringContaining("Chad Warner"), expect.stringContaining("Will Ashcroft"),
      expect.stringContaining("Zac Bailey"), expect.stringContaining("Also polled"),
      expect.stringContaining("Outside the top 3"),
    ]);
    expect(within(items[4]).getByText("Quiet Game")).toBeInTheDocument();
    expect(items[4]).toHaveAttribute("aria-current", "true");
    expect(items[4].className).toContain("border-dashed");
  });

  test("before the count, a picked player outside the top is labelled Outside the top, not Also polled", () => {
    const picked = { ...pv("x", "Quiet Game", "Sydney", 0.01, 0.05), outside_top: true };
    const g = game("G1", { players: [...game("G1", {}).players.map((p) => ({ ...p, actual_votes: null })), picked] });
    render(<BrownlowGames data={data([g], false)} asOf={16} picked="x" />);
    expect(screen.queryByText("Also polled")).toBeNull();
    expect(screen.getByText("Outside the top 3")).toBeInTheDocument();
  });

  test("no Also polled label when every player is in the top", () => {
    render(<BrownlowGames data={data([game("G1")])} asOf={16} />);
    expect(screen.queryByText("Also polled")).toBeNull();
  });
  test("a player's chip is always his club's own, even in a game where the band uses the clash colour", () => {
    const g = game("G7", { home_team: "St Kilda", away_team: "Gold Coast", players: [
      pv("G7a", "Noah Anderson", "Gold Coast", 0.34, 1.8, 2),
      pv("G7b", "Max Hall", "St Kilda", 0.05, 0.4, 1),
    ] });
    render(<BrownlowGames data={data([g])} asOf={16} />);
    const chip = (name: string) =>
      within(screen.getByText(name).closest("li") as HTMLElement).getAllByText(/^(GCS|STK)$/)[0];
    expect(chip("Noah Anderson")).toHaveStyle({ backgroundColor: team("Gold Coast").colour });
    expect(chip("Max Hall")).toHaveStyle({ backgroundColor: team("St Kilda").colour });
  });
});
