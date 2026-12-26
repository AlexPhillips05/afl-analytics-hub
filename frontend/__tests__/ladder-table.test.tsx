import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, test } from "vitest";

import { LadderTable } from "@/components/ladder-table";
import type { Ladder, LadderTeam } from "@/lib/api";

const DEFAULT = { key: "pts", dir: "desc", isDefault: true } as const;

beforeEach(() => localStorage.clear());

function club(rank: number, team: string, points: number, projection = true): LadderTeam {
  return {
    rank, team, played: 3, wins: points / 4, losses: 3 - points / 4, draws: 0, points_for: 240, points_against: 220,
    percentage: 109.09, points, rating: 1617.3, finished: null, rank_change: null,
    projection: projection
      ? { expected_wins: 14.2, expected_points: 56.8, expected_percentage: 112.4, finals: 0.81, top4: 0.32,
          first: 0.05, positions: [0.05, 0.27, 0.3, 0.38] }
      : null,
  };
}

const LIVE: Ladder = {
  season: 2027, finals_spots: 2, as_of: "2027-04-12", latest_round: "Round 3", status: "in-progress",
  projection_run: { simulations: 10000, generated_at: "2027-04-13T00:00:00Z" }, points_per_elo: 0.128, after_round: null, source: null,
  teams: [club(1, "Sydney", 12), club(2, "Geelong", 8), club(3, "Footscray", 4), club(4, "West Coast", 0)],
};

describe("LadderTable", () => {
  test("lists clubs in order with actual and projected columns", () => {
    render(<LadderTable ladder={LIVE} sort={DEFAULT} />);

    const rows = screen.getAllByRole("row").filter((r) => r.dataset.club);
    expect(rows.map((r) => r.dataset.club)).toEqual(["Sydney", "Geelong", "Footscray", "West Coast"]);
    const sydney = rows[0];
    expect(within(sydney).getByRole("rowheader")).toHaveTextContent("Sydney Swans");
    expect(sydney).toHaveTextContent("109.1");     // percentage
    expect(sydney).toHaveTextContent("14.2");      // projected wins
    expect(sydney).toHaveTextContent("81%");       // finals chance
    expect(screen.getByRole("columnheader", { name: "Finals" })).toBeInTheDocument();
  });

  test("movement since the previous round: green up, red down, nothing for no move", () => {
    const moved = { ...LIVE, teams: LIVE.teams.map((t, i) => ({ ...t, rank_change: [2, -1, 0, null][i] })) };
    render(<LadderTable ladder={moved} sort={DEFAULT} />);

    const header = (club: string) =>
      within(screen.getAllByRole("row").find((r) => r.dataset.club === club)!).getByRole("rowheader");
    const up = within(header("Sydney")).getByTitle("Up 2 places since last round");
    expect(up).toHaveTextContent("▲2");
    expect(up.querySelector(".text-up")).toHaveTextContent("▲");
    const down = within(header("Geelong")).getByTitle("Down 1 place since last round");
    expect(down).toHaveTextContent("▼1");
    expect(down.querySelector(".text-down")).toHaveTextContent("▼");
    expect(header("Footscray").querySelector("[data-move]")).toBeNull();
    expect(header("West Coast").querySelector("[data-move]")).toBeNull();
  });

  test("the finals line sits under the last finals spot, the top-4 line under 4th", () => {
    render(<LadderTable ladder={LIVE} sort={DEFAULT} />);

    // Divider rows are aria-hidden (decoration for sighted readers), so walk the DOM rather than the role tree.
    const dividerRow = screen.getByText("Finals line").closest("tr")!;
    expect((dividerRow.previousElementSibling as HTMLElement).dataset.club).toBe("Geelong");   // 2 finals spots here
  });

  test("each club's finish strip is described for screen readers", () => {
    render(<LadderTable ladder={LIVE} sort={DEFAULT} />);

    expect(screen.getAllByRole("img", { name: "Most likely 4th (38%); 95% chance of 2nd to 4th" })).toHaveLength(4);
  });

  test("each club's rating as points vs average, with Elo on hover", () => {
    render(<LadderTable ladder={LIVE} sort={DEFAULT} />);

    expect(screen.getByRole("columnheader", { name: "Rating" })).toBeInTheDocument();
    const cell = within(screen.getAllByRole("row").find((r) => r.dataset.club === "Sydney")!).getByText("+15.0");
    expect(cell).toHaveAttribute("title", "1617 Elo");
  });

  test("the Elo is also readable text, not only a tooltip", () => {
    render(<LadderTable ladder={LIVE} sort={DEFAULT} />);

    const cell = within(screen.getAllByRole("row").find((r) => r.dataset.club === "Sydney")!).getByText("+15.0").closest("td")!;
    expect(cell).toHaveTextContent(", 1617 Elo");
    expect(cell).not.toHaveTextContent("carried");
    expect(screen.getByRole("columnheader", { name: "Rating" })).not.toHaveAttribute("title");
  });

  test("before the season starts, ratings are described as carried into it", () => {
    render(<LadderTable ladder={{ ...LIVE, status: "pre-season" }} sort={DEFAULT} />);

    const title = "Carried into 2027: last season's rating, pulled part of the way back to average";
    expect(screen.getByTitle(title)).toHaveTextContent("Rating");
    const cell = within(screen.getAllByRole("row").find((r) => r.dataset.club === "Sydney")!).getByText("+15.0").closest("td")!;
    expect(cell).toHaveTextContent(", 1617 Elo, carried into 2027");
    expect(cell).toHaveAttribute("title", "1617 Elo, carried into 2027");
  });

  test("a club with no rating shows a dash; no stored scale shows Elo", () => {
    render(<LadderTable ladder={{ ...LIVE, points_per_elo: null,
                                  teams: [{ ...LIVE.teams[0], rating: null }, ...LIVE.teams.slice(1)] }} sort={DEFAULT} />);

    const rows = screen.getAllByRole("row").filter((r) => r.dataset.club);
    expect(within(rows[0]).getAllByText("–").length).toBeGreaterThan(0);
    expect(within(rows[1]).getByText("1617")).toBeInTheDocument();
  });

  test("a past season shows only the actual columns", () => {
    render(<LadderTable ladder={{ ...LIVE, status: "final", projection_run: null,
                                  teams: LIVE.teams.map((t) => ({ ...t, projection: null })) }} sort={DEFAULT} />);

    expect(screen.queryByRole("columnheader", { name: "Finals" })).toBeNull();
    expect(screen.queryAllByRole("img")).toHaveLength(0);
  });

  test("a 10-spot season puts the Top 4 and Finals lines in place, with no separate Wildcard line", () => {
    const teams = Array.from({ length: 12 }, (_, i) => club(i + 1, `Club ${i + 1}`, 48 - i * 4));
    render(<LadderTable ladder={{ ...LIVE, finals_spots: 10, teams }} sort={DEFAULT} />);

    // Divider rows are aria-hidden, so find them in the DOM and check the club row just above each.
    const dividerRow = (label: string) =>
      screen.getAllByText(label).map((e) => e.closest("tr")!).find((r) => !r.dataset.club && r.getAttribute("aria-hidden"))!;
    const clubAbove = (label: string) => (dividerRow(label).previousElementSibling as HTMLElement).dataset.club;
    expect(clubAbove("Top 4")).toBe("Club 4");
    expect(clubAbove("Finals line")).toBe("Club 10");
    expect(screen.queryByText(/Wildcard/)).toBeNull();
  });

  test("the finish strip's column is titled, with its ends labelled 1st and last", () => {
    render(<LadderTable ladder={LIVE} sort={DEFAULT} />);

    const header = screen.getByRole("columnheader", { name: /Finishing position %/ });
    expect(header).toHaveTextContent("1st");
    expect(header).toHaveTextContent("4th"); // four clubs in this sample
  });

  test("a club with no games played shows a dash for percentage", () => {
    const fresh = { ...club(1, "Sydney", 0), played: 0, wins: 0, losses: 0, percentage: 0 };
    render(<LadderTable ladder={{ ...LIVE, teams: [fresh] }} sort={DEFAULT} />);

    const cells = within(screen.getAllByRole("row").find((r) => r.dataset.club)!).getAllByRole("cell");
    expect(cells[1]).toHaveTextContent("–");   // cells: Pts, %, ...
    expect(cells[1]).not.toHaveTextContent("0.0");
  });

  test("when projected, Finals comes before P", () => {
    render(<LadderTable ladder={LIVE} sort={DEFAULT} />);

    const names = screen.getAllByRole("columnheader").map((h) => h.textContent);
    expect(names.indexOf("Finals")).toBeGreaterThan(-1);
    expect(names.indexOf("Finals")).toBeLessThan(names.indexOf("P"));
  });
});

describe("LadderTable sorting", () => {
  const heads = () => screen.getAllByRole("columnheader").map((h) => h.textContent?.replace(/[▼▲]/g, "").trim());

  test("projected columns come straight after points and percentage", () => {
    render(<LadderTable ladder={LIVE} sort={DEFAULT} />);
    const names = heads();
    const order = ["Club", "Pts", "%", "Proj Pts", "Proj %", "Proj W", "Rating", "Finals", "Top 4", "1st"];
    expect(order.map((n) => names.findIndex((h) => h?.startsWith(n)))).toEqual([...order.keys()]);
    expect(names.findIndex((h) => h?.startsWith("Finishing position"))).toBeLessThan(names.indexOf("P"));
  });

  test("an unprojected season keeps Club, Pts, %, Rating, then the record", () => {
    render(<LadderTable ladder={{ ...LIVE, status: "final", projection_run: null,
                                  teams: LIVE.teams.map((t) => ({ ...t, projection: null })) }} sort={DEFAULT} />);
    expect(heads().slice(0, 8)).toEqual(["Club", "Pts", "%", "Rating", "P", "W", "L", "D"]);
  });

  test("only the sorted column uses the condensed voice", () => {
    const { unmount } = render(<LadderTable ladder={LIVE} sort={DEFAULT} />);
    let cells = within(screen.getAllByRole("row").find((r) => r.dataset.club === "Sydney")!).getAllByRole("cell");
    expect(cells[0]).toHaveClass("cond");          // Pts
    expect(cells[6]).not.toHaveClass("cond");      // Finals (cells: Pts, %, Proj Pts, Proj %, Proj W, Rating, Finals, ...)
    unmount();
    render(<LadderTable ladder={LIVE} sort={{ key: "finals", dir: "desc", isDefault: false }} />);
    cells = within(screen.getAllByRole("row").find((r) => r.dataset.club === "Sydney")!).getAllByRole("cell");
    expect(cells[0]).not.toHaveClass("cond");
    expect(cells[6]).toHaveClass("cond");
  });

  test("the sorted heading carries aria-sort and an arrow; its link flips direction", () => {
    render(<LadderTable ladder={LIVE} sort={{ key: "finals", dir: "desc", isDefault: false }} />);
    const finals = screen.getByRole("columnheader", { name: "Finals" });
    expect(finals).toHaveAttribute("aria-sort", "descending");
    expect(finals).toHaveTextContent("▼");
    expect(within(finals).getByRole("link")).toHaveAttribute("href", "/ladder?season=2027&sort=finals&dir=asc");
    const pct = screen.getByRole("columnheader", { name: "%" });
    expect(pct).toHaveAttribute("aria-sort", "none");
    expect(within(pct).getByRole("link")).toHaveAttribute("href", "/ladder?season=2027&sort=pct&dir=desc");
    expect(within(screen.getByRole("columnheader", { name: "Pts" })).getByRole("link"))
      .toHaveAttribute("href", "/ladder?season=2027");   // back to the default
  });

  test("the finishing-position strip heading is not a sort link", () => {
    render(<LadderTable ladder={LIVE} sort={DEFAULT} />);
    expect(within(screen.getByRole("columnheader", { name: /Finishing position/ })).queryByRole("link")).toBeNull();
  });

  test("no dividers when sorted; rank stays the ladder position", () => {
    const reversed = { ...LIVE, teams: [...LIVE.teams].reverse() };
    render(<LadderTable ladder={reversed} sort={{ key: "pts", dir: "asc", isDefault: false }} />);
    expect(screen.queryByText("Finals line")).toBeNull();
    const first = screen.getAllByRole("row").find((r) => r.dataset.club)!;
    expect(first.dataset.club).toBe("West Coast");
    expect(within(first).getByRole("rowheader")).toHaveTextContent(/^4/);
  });
});

describe("LadderTable finish", () => {
  const FINISHED = { ...LIVE, teams: LIVE.teams.map((t, i) => ({ ...t, finished: [3, 1, 2, 4][i] })) };

  test("a Finished column after the strip, before the record", () => {
    render(<LadderTable ladder={FINISHED} sort={DEFAULT} round={5} />);
    const names = screen.getAllByRole("columnheader").map((h) => h.textContent ?? "");
    const at = (n: string) => names.findIndex((h) => h.startsWith(n));
    expect(at("Finished")).toBeGreaterThan(at("Finishing position"));
    expect(at("Finished")).toBeLessThan(names.indexOf("P"));
    expect(screen.getAllByRole("row").find((r) => r.dataset.club === "Sydney")).toHaveTextContent("3rd");
    expect(within(screen.getByRole("columnheader", { name: "Finished" })).getByRole("link").getAttribute("href"))
      .toContain("round=5&sort=finished&dir=asc");
  });

  test("no Finished column without a finish", () => {
    render(<LadderTable ladder={LIVE} sort={DEFAULT} />);
    expect(screen.queryByRole("columnheader", { name: "Finished" })).toBeNull();
  });
});
