import { render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { CountSheet } from "@/components/count-sheet";
import type { BrownlowSheet, SheetCell, SheetPlayer } from "@/lib/api";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const cell = (round: number, status: SheetCell["status"], expected: number | null = null,
  actual: number | null = null, fixture: string | null = null): SheetCell => ({
  round, status, expected_votes: expected, actual_votes: actual, fixture_id: fixture,
});

function player(over: Partial<SheetPlayer> & Pick<SheetPlayer, "player_id" | "name" | "cells">): SheetPlayer {
  return {
    team: "Collingwood", votes_so_far: 3.2, expected_total: 9.8, low: 6, high: 14, p_win: 0.1, p_top3: 0.4,
    ineligible: false, actual_votes: null, win_trend: [{ round: 1, p_win: 0.1 }, { round: 2, p_win: 0.1 }], ...over,
  };
}

function sheet(counted: boolean): BrownlowSheet {
  const actual = (n: number) => (counted ? n : null);
  return {
    season: 2026, round: 2, source: "backtest", simulations: 10000, generated_at: "2026-06-01T00:00:00Z", counted,
    winners: counted ? ["a"] : [],
    rounds: [1, 2, 3, 4],
    players: [
      player({
        player_id: "a", name: "Nick Daicos", p_win: 0.62, p_top3: 0.97, actual_votes: actual(31),
        win_trend: [{ round: 1, p_win: 0.5 }, { round: 2, p_win: 0.62 }],
        cells: [cell(1, "played", 2.9, actual(3), "F1"), cell(2, "dnp"), cell(3, "projected", 1.2), cell(4, "bye")],
      }),
      player({
        player_id: "b", name: "Tom Banned", team: "Sydney", p_win: null, ineligible: true, actual_votes: actual(12),
        win_trend: [{ round: 1, p_win: null }, { round: 2, p_win: null }],
        cells: [cell(1, "bye"), cell(2, "awaiting", null, null, "F2"), cell(3, "projected", 0.8),
          cell(4, "projected", 0.8)],
      }),
      player({
        player_id: "c", name: "Max Gawn", team: "Melbourne", p_win: 0.21, actual_votes: actual(9),
        cells: [cell(1, "played", 0.3, actual(0), "F1"), cell(2, "played", 1.7, actual(1), "F3"),
          cell(3, "projected", 1.1), cell(4, "projected", 1.1)],
      }),
    ],
  };
}

const row = (name: string) => screen.getAllByRole("row").find((r) => r.dataset.player === name)!;
const cellOf = (name: string, round: number) =>
  row(name).querySelector<HTMLElement>(`[data-round="${round}"]`)!;

describe("CountSheet", () => {
  test("draws `limit` players, cut after sorting, and its links keep the limit", () => {
    render(<CountSheet sheet={sheet(true)} projectedRounds={[1, 2]} limit={1} sort={{ key: "expected", dir: "asc" }} />);
    expect(screen.getAllByRole("row")).toHaveLength(2); // the heading row and one player
    expect(screen.getAllByRole("link", { name: /^Sort by win/ })[0]).toHaveAttribute("href", expect.stringContaining("limit=1"));
  });
  test("cells carry no visually hidden or positioned parts away from the AFTER rule (phones scroll them)", () => {
    render(<CountSheet sheet={sheet(true)} projectedRounds={[1, 2]} />);
    for (const td of document.querySelectorAll('td[data-round]:not([data-after])')) {
      expect(td).not.toHaveClass("relative");
      expect(td.querySelector(".sr-only")).toBeNull();
    }
  });

  test("a counted season's winner carries the medal beside the name; other rows and uncounted sheets do not", () => {
    const { unmount } = render(<CountSheet sheet={sheet(true)} projectedRounds={[1, 2]} />);
    const medal = within(row("Nick Daicos")).getByRole("img", { name: "Won the 2026 Brownlow Medal" });
    expect(row("Nick Daicos").querySelector("th")).toContainElement(medal);
    expect(within(row("Max Gawn")).queryByRole("img", { name: /Brownlow Medal/ })).toBeNull();
    expect(within(row("Tom Banned")).queryByRole("img", { name: /Brownlow Medal/ })).toBeNull();
    unmount();

    render(<CountSheet sheet={sheet(false)} projectedRounds={[1, 2]} />);
    expect(screen.queryByRole("img", { name: /Brownlow Medal/ })).toBeNull();
  });

  test("vote cells fill in a diagonal: delayed by column and by the row's place on screen", () => {
    render(<CountSheet sheet={sheet(true)} projectedRounds={[1, 2]} />);
    const fill = (name: string, round: number) => cellOf(name, round).querySelector<HTMLElement>(".vote-fill")!;
    expect(fill("Nick Daicos", 1).style.getPropertyValue("--col")).toBe("0");
    expect(fill("Nick Daicos", 1).style.getPropertyValue("--row")).toBe("0");
    expect(fill("Max Gawn", 2).style.getPropertyValue("--col")).toBe("1");
    expect(fill("Max Gawn", 2).style.getPropertyValue("--row")).toBe("2");
  });

  test("each status gets its treatment and accessible text", () => {
    render(<CountSheet sheet={sheet(true)} projectedRounds={[1, 2]} />);

    const solid = screen.getByRole("link", { name: "Round 1: 2.9 expected votes, 3 actual" });
    expect(solid).toHaveAttribute("href", "/brownlow?season=2026&round=2&games=1&player=a#game-F1");
    expect(cellOf("Nick Daicos", 1).dataset.step).toBe("4");
    expect(cellOf("Nick Daicos", 1).querySelectorAll("[data-pip]")).toHaveLength(3);
    expect(within(cellOf("Nick Daicos", 2)).getByRole("img", { name: "Round 2: did not play" })).toBeInTheDocument();
    expect(cellOf("Nick Daicos", 2).dataset.status).toBe("dnp");
    expect(within(cellOf("Nick Daicos", 3)).getByRole("img", { name: "Round 3: projected, 1.2 expected votes" })).toBeInTheDocument();
    expect(within(cellOf("Nick Daicos", 3)).queryByRole("link")).toBeNull();
    expect(within(cellOf("Nick Daicos", 4)).getByRole("img", { name: "Round 4: bye" })).toBeInTheDocument();
    expect(within(cellOf("Tom Banned", 2)).getByRole("img", { name: "Round 2: played, estimate to come" })).toBeInTheDocument();
    expect(within(cellOf("Tom Banned", 2)).queryByRole("link")).toBeNull();

    // A small estimate still links; a lighter step and no pips for 0 actual votes.
    const faint = screen.getByRole("link", { name: "Round 1: 0.3 expected votes, 0 actual" });
    expect(faint).toHaveAttribute("href", "/brownlow?season=2026&round=2&games=1&player=c#game-F1");
    expect(cellOf("Max Gawn", 1).dataset.step).toBe("1");
    expect(cellOf("Max Gawn", 1).querySelectorAll("[data-pip]")).toHaveLength(0);
    expect(cellOf("Max Gawn", 2).dataset.step).toBe("3");
  });

  test("the AFTER rule sits after the chosen round's column", () => {
    render(<CountSheet sheet={sheet(false)} projectedRounds={[1, 2]} />);

    const label = screen.getByText("After R2");
    const th = label.closest("th")!;
    expect(th.dataset.round).toBe("2");
    expect(th.dataset.after).toBe("true");
    expect(cellOf("Max Gawn", 2).dataset.after).toBe("true");
    expect(cellOf("Max Gawn", 1).dataset.after).toBeUndefined();
    expect(cellOf("Max Gawn", 3).dataset.after).toBeUndefined();
  });

  test("round buttons: chosen one marked, rounds without a projection disabled", () => {
    render(<CountSheet sheet={sheet(false)} projectedRounds={[1, 2]} />);

    expect(screen.getByRole("link", { name: "After round 1" }))
      .toHaveAttribute("href", "/brownlow?season=2026&round=1");
    expect(screen.getByRole("link", { name: "After round 2" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: "After round 3" })).toBeDisabled();
  });

  test("the leader's win chance is a chip; an ineligible player shows Ineligible and no chance", () => {
    render(<CountSheet sheet={sheet(false)} projectedRounds={[1, 2]} />);

    const chips = document.querySelectorAll("[data-leader]");
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) {
      expect(chip).toHaveTextContent("62%");
      expect(chip.closest("tr")!.dataset.player).toBe("Nick Daicos");
    }
    expect(within(row("Max Gawn")).getAllByText("21%").length).toBeGreaterThan(0);
    expect(row("Max Gawn").querySelector("[data-leader]")).toBeNull();
    expect(within(row("Tom Banned")).getAllByText("Ineligible").length).toBeGreaterThan(0);
    expect(row("Tom Banned").querySelector("[data-leader]")).toBeNull();
  });

  test("summary columns follow the season: actual votes only once counted", () => {
    const { unmount } = render(<CountSheet sheet={sheet(true)} projectedRounds={[1, 2]} />);
    expect(screen.getAllByRole("columnheader", { name: /^Sort by actual/ }).length).toBeGreaterThan(0);
    expect(within(row("Nick Daicos")).getAllByText("31").length).toBeGreaterThan(0);
    unmount();

    render(<CountSheet sheet={sheet(false)} projectedRounds={[1, 2]} />);
    expect(screen.queryByRole("columnheader", { name: /^Sort by actual/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Round 1: 2.9 expected votes" })).toBeInTheDocument();
    expect(cellOf("Nick Daicos", 1).querySelectorAll("[data-pip]")).toHaveLength(0);
    for (const name of [/^Sort by votes so far/, /^Sort by expected/, /^Sort by win/, /^Sort by top 3/]) {
      expect(screen.getAllByRole("columnheader", { name }).length).toBeGreaterThan(0);
    }
  });

  test("projected cells: a washed, hatched block at the played steps; the first one prints the per-game rate", () => {
    render(<CountSheet sheet={sheet(false)} projectedRounds={[1, 2]} />);
    const [r3, r4] = [cellOf("Tom Banned", 3), cellOf("Tom Banned", 4)];
    expect(r3.dataset.step).toBe("2");
    expect(r3.dataset.rate).toBe("");
    expect(r3.querySelector("[data-wash]")).toHaveTextContent("0.8");
    expect(r4.dataset.rate).toBeUndefined();
    expect(r4.querySelector("[data-wash]")!.textContent).toBe("");
    expect(r4.querySelector("[data-wash]")).toHaveClass("hatch-wash");
    expect(cellOf("Max Gawn", 3).querySelector("[data-wash]")).toHaveTextContent("1.1");
  });

  test("after the name (below lg) the chances come before the range bar and votes so far", () => {
    render(<CountSheet sheet={sheet(true)} projectedRounds={[1, 2]} />);
    const start = screen.getAllByRole("columnheader").filter((th) => th.className.includes("lg:hidden"));
    expect(start.map((th) => th.textContent)).toEqual(
      ["Expected", "Win", "Top 3", "10–90% Outcome Range", "Votes so far", "Actual", "Diff"]);
  });

  test("rows are ranked and described in a caption", () => {
    render(<CountSheet sheet={sheet(false)} projectedRounds={[1, 2]} />);

    expect(screen.getByRole("table")).toHaveAccessibleName(/2026 Brownlow count after Round 2/);
    const header = within(row("Max Gawn")).getByRole("rowheader");
    expect(header).toHaveTextContent("3");
    expect(header).toHaveTextContent("Max Gawn");
  });

  test("a sorted sheet orders rows by the column, keeps projected ranks and the leader chip, and marks aria-sort", () => {
    // Projected order a, b, c; by top 3 (largest first) c, a, b would need distinct values: p_top3 .97, .4, .4 -> use win
    const sorted = sheet(true);
    sorted.players[2] = { ...sorted.players[2], p_top3: 0.99 };
    render(<CountSheet sheet={sorted} projectedRounds={[1, 2]} sort={{ key: "top3", dir: "desc" }} games={3} />);

    const names = screen.getAllByRole("row").filter((r) => r.dataset.player).map((r) => r.dataset.player);
    expect(names).toEqual(["Max Gawn", "Nick Daicos", "Tom Banned"]);
    const rankOf = (n: string) => row(n).querySelector("th")!.textContent;
    expect(rankOf("Max Gawn")).toMatch(/^3/);
    expect(rankOf("Nick Daicos")).toMatch(/^1/);
    expect(rankOf("Tom Banned")).toMatch(/^2/);
    // The leader chip stays on the projected leader, not the first row.
    expect(row("Nick Daicos").querySelectorAll("[data-leader]").length).toBeGreaterThan(0);
    expect(row("Max Gawn").querySelector("[data-leader]")).toBeNull();

    const top3 = screen.getAllByRole("columnheader", { name: /top 3/i, hidden: true });
    expect(top3).toHaveLength(2);
    for (const th of top3) expect(th).toHaveAttribute("aria-sort", "descending");
    expect(screen.getAllByRole("columnheader", { hidden: true }).filter((h) => h.hasAttribute("aria-sort"))).toHaveLength(2);

    // Both copies link to the next sort (smallest first), keeping the games round.
    const links = screen.getAllByRole("link", { name: "Sort by top 3, largest first", hidden: true });
    expect(links).toHaveLength(2);
    for (const l of links) expect(l).toHaveAttribute("href", "/brownlow?season=2026&round=2&games=3&sort=top3&dir=asc");
    // An inactive heading starts largest first.
    for (const l of screen.getAllByRole("link", { name: "Sort by win", hidden: true })) {
      expect(l).toHaveAttribute("href", "/brownlow?season=2026&round=2&games=3&sort=win&dir=desc");
    }
    // Cell links and round buttons keep the sort.
    expect(screen.getByRole("link", { name: "Round 1: 2.9 expected votes, 3 actual" }))
      .toHaveAttribute("href", "/brownlow?season=2026&round=2&games=1&player=a&sort=top3&dir=desc#game-F1");
    expect(screen.getByRole("link", { name: "After round 1" }))
      .toHaveAttribute("href", "/brownlow?season=2026&round=1&sort=top3&dir=desc");
  });
});
