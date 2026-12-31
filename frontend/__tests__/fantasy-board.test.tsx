import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { FantasyBoardTable, FantasyHeader, FantasyKey } from "@/components/fantasy-board";
import { FantasyPeriod, FantasyRoundPeriod, FantasySettings } from "@/components/fantasy-settings";
import type { FantasyBoard, FantasyPlayerRow, FantasySeason } from "@/lib/api";
import { matchesSearch, parseFantasyParams } from "@/lib/fantasy";
import { team } from "@/lib/teams";

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }) }));
beforeEach(() => {
  push.mockClear();
  replace.mockClear();
});

const row = (i: number, over: Partial<FantasyPlayerRow> = {}): FantasyPlayerRow => ({
  player_id: `p${i}`, name: `Player ${i}`, team: "Carlton", positions: ["MID"], position_fallback: false,
  games_so_far: 0, avg_so_far: null, expected_games_remaining: 19.4, expected_rest_avg: 100 - i * 0.2,
  expected_season_avg: 100 - i * 0.2, expected_season_total: 1900 - i * 4, season_avg_p10: 85 - i * 0.2,
  season_avg_p90: 115 - i * 0.2, season_total_p10: 1500, season_total_p90: 2300, chance_next: 0.92,
  af_proj_avg: null, af_status: null, ppr: 90, vorp: 12.34 - i * 0.2, vorp_position: "MID", rank: i + 1, ...over,
});

/** `n` players 0.2 apart on average, except a 5-point drop after the 10th (index 9). */
function players(n: number): FantasyPlayerRow[] {
  return Array.from({ length: n }, (_, i) => {
    const avg = 110 - i * 0.2 - (i >= 10 ? 5 : 0);
    return row(i, { expected_season_avg: avg, season_avg_p10: avg - 15, season_avg_p90: avg + 15 });
  });
}

const board = (list: FantasyPlayerRow[], over: Partial<FantasyBoard> = {}): FantasyBoard => ({
  season: 2027, round: -1, source: "live", remaining_rounds: 24,
  settings: { league_size: 10, def: 2, mid: 3, ruc: 1, fwd: 2, bench: 4, sort: "avg" }, players: list, ...over,
});

const bodyRows = () => screen.getAllByRole("row").filter((r) => r.hasAttribute("data-player"));

describe("FantasyBoardTable", () => {
  test("rows in sort order, ranked, with a tier rule where the average drops", () => {
    const list = players(30);
    // Shuffle so the order must come from the sort, not the API.
    render(<FantasyBoardTable board={board([...list].reverse())} params={parseFantasyParams({})} />);
    const rows = bodyRows();
    expect(rows[0]).toHaveAttribute("data-player", "Player 0");
    expect(rows[29]).toHaveAttribute("data-player", "Player 29");
    expect(within(rows[0]).getByText("1")).toBeInTheDocument();
    const tiers = Array.from(document.querySelectorAll("[data-tier]"));
    expect(tiers.map((t) => t.textContent)).toEqual(["Tier 1", "Tier 2"]);
    // The second tier starts at the 11th player.
    const second = tiers[1].closest("tbody")!;
    expect(within(second).getAllByRole("row")[1]).toHaveAttribute("data-player", "Player 10");
  });

  test("no AF projection column, even when the API sends one", () => {
    render(<FantasyBoardTable board={board([row(0, { af_proj_avg: 95.4, af_status: "injured" })])}
                              params={parseFantasyParams({})} />);
    expect(screen.queryByRole("columnheader", { name: /AF/ })).toBeNull();
    expect(screen.queryByText("95.4")).toBeNull();
    expect(screen.queryByText("Injured")).toBeNull();
  });

  test("last season's average, headed by the year, a dash with no games", () => {
    render(<FantasyBoardTable board={board([row(0, { last_season_avg: 107.46, last_season_games: 21 }), row(1)])}
                              params={parseFantasyParams({})} />);
    const head = screen.getByRole("columnheader", { name: /last season's average/ });
    expect(head).toHaveTextContent("2026 avg");
    expect(within(head).getByRole("link")).toHaveAttribute("href", "/fantasy?sort=last");
    const [first, second] = bodyRows();
    const cell = within(first).getByText("107.5").closest("td")!;
    expect(cell).toHaveAttribute("title", "107.5 average from 21 games in 2026");
    expect(within(second).getAllByText("—").length).toBeGreaterThan(0);
  });

  test("the Pos heads are left-aligned over their tags", () => {
    render(<FantasyBoardTable board={board([row(0)])} params={parseFantasyParams({})} />);
    for (const head of screen.getAllByRole("columnheader", { name: "Pos" })) {
      expect(head).toHaveClass("text-left");
      expect(head).not.toHaveClass("text-right");
    }
  });

  test("the fallback position mark only where positions are ours", () => {
    render(<FantasyBoardTable board={board([row(0, { position_fallback: true }), row(1)])}
                              params={parseFantasyParams({})} />);
    const rows = bodyRows();
    // Beside his position chips, in the Pos cell after the player (at every width).
    const marks = within(rows[0]).getAllByTitle(/team line-up/);
    expect(marks).toHaveLength(1);
    for (const m of marks) expect(m.closest("td")).not.toBeNull();
    expect(within(rows[1]).queryByTitle(/team line-up/)).toBeNull();
  });

  test("no total range text when p10 equals p90", () => {
    render(<FantasyBoardTable board={board([row(0, { season_total_p10: 1500, season_total_p90: 1500, expected_season_total: 1500 })])}
                              params={parseFantasyParams({})} />);
    expect(document.querySelector('td[title*="outcome range"]')).toBeNull();
    expect(document.querySelector("td .sr-only")).toBeNull();
  });

  test("a finished season (no range left) draws the average's mark alone", () => {
    render(<FantasyBoardTable board={board([row(0, { expected_season_avg: 104.2, season_avg_p10: 104.2,
      season_avg_p90: 104.2 })])} params={parseFantasyParams({})} />);
    const bar = screen.getByRole("img", { name: "Season average 104.2" });
    expect(bar.querySelector(".range-wipe")).toBeNull();
    expect(bar.querySelector("[data-mark=expected]")).not.toBeNull();
  });

  test("a player on the injury list carries the injury cross after his name", () => {
    const injury = { injury: "Knee", estimated_return: "Season", updated_date: "2027-03-04", kind: "season" } as const;
    render(<FantasyBoardTable board={board([row(0, { injury }), row(1)])} params={parseFantasyParams({})} />);
    const rows = bodyRows();
    const cross = within(rows[0]).getByTitle("Knee · Season (injury list, 4 Mar)");
    expect(cross.closest("th")).not.toBeNull(); // in the pinned name cell, not the Pos cells
    expect(cross).toHaveTextContent("Injured: Knee · Season (injury list, 4 Mar)");
    expect(within(rows[1]).queryByTitle(/injury list/)).toBeNull();
  });

  test("the key explains the injury cross only when someone on the board carries it", () => {
    const injury = { injury: "Knee", estimated_return: "Season", updated_date: "2027-03-04", kind: "season" } as const;
    const { unmount } = render(<FantasyKey board={board([row(0, { injury }), row(1)])} />);
    expect(screen.getByRole("list", { name: "Key to the board" })).toHaveTextContent(/hover for details/);
    unmount();
    render(<FantasyKey board={board([row(0), row(1)])} />);
    expect(screen.getByRole("list", { name: "Key to the board" })).not.toHaveTextContent(/cross/);
  });

  test("VORP signed to one decimal with a true minus", () => {
    render(<FantasyBoardTable board={board([row(0, { vorp: 12.34 }), row(1, { vorp: -3.26 })])}
                              params={parseFantasyParams({})} />);
    const rows = bodyRows();
    expect(within(rows[0]).getByText("+12.3")).toBeInTheDocument();
    expect(within(rows[1]).getByText("−3.3")).toBeInTheDocument();
  });

  test("Footscray is shown as the Western Bulldogs", () => {
    render(<FantasyBoardTable board={board([row(0, { team: "Footscray" })])} params={parseFantasyParams({})} />);
    const r = bodyRows()[0];
    expect(within(r).getByText(team("Footscray").code)).toBeInTheDocument();
    expect(within(r).getByText(/Western Bulldogs/)).toBeInTheDocument();
    expect(r.textContent).not.toMatch(/Footscray/);
  });

  test("an accessible range for each row", () => {
    render(<FantasyBoardTable board={board([row(0, { expected_season_avg: 104.94, season_avg_p10: 87.2,
      season_avg_p90: 123.4 })])} params={parseFantasyParams({})} />);
    expect(screen.getByRole("img", { name: "Season average 104.9, 10–90% outcome range 87 to 123" })).toBeInTheDocument();
  });

  test("a row without a range draws no bar", () => {
    render(<FantasyBoardTable board={board([row(0, { expected_season_avg: null, season_avg_p10: null,
      season_avg_p90: null })])} params={parseFantasyParams({})} />);
    expect(screen.queryByRole("img")).toBeNull();
  });

  test("the top 100, then Show all", () => {
    const { unmount } = render(<FantasyBoardTable board={board(players(120))} params={parseFantasyParams({})} />);
    expect(bodyRows()).toHaveLength(100);
    expect(screen.getByRole("link", { name: "Show all 120 players" })).toHaveAttribute("href", "/fantasy?all=1");
    unmount();

    render(<FantasyBoardTable board={board(players(100))} params={parseFantasyParams({})} />);
    expect(bodyRows()).toHaveLength(100);
    expect(screen.queryByRole("link", { name: /Show all/ })).toBeNull();
  });

  test("all=1 or a position filter shows the full pool", () => {
    const { unmount } = render(
      <FantasyBoardTable board={board(players(120))} params={parseFantasyParams({ all: "1" })} />,
    );
    expect(bodyRows()).toHaveLength(120);
    expect(screen.getByRole("link", { name: "Show the top 100" })).toHaveAttribute("href", "/fantasy");
    unmount();
    render(<FantasyBoardTable board={board(players(120))} params={parseFantasyParams({ position: "MID" })} />);
    expect(bodyRows()).toHaveLength(120);
  });

  test("each row's details toggle links to its panel, keeping the settings", () => {
    render(<FantasyBoardTable board={board([row(0)])} params={parseFantasyParams({ sort: "vorp", mid: "4" })} />);
    expect(screen.getByRole("link", { name: /Player 0/ }))
      .toHaveAttribute("href", "/fantasy?sort=vorp&mid=4&player=p0");
  });
});

const seasons: FantasySeason[] = [
  { season: 2027, source: "live", rounds: [-1] },
  { season: 2026, source: "backtest", rounds: [-1, 0, 1, 2] },
];

describe("FantasyHeader", () => {
  test("live pre-season: the chip says Pre-season, and the page says how to use it", () => {
    render(<FantasyHeader season={2027} round={-1} source="live" seasons={seasons}
                          params={parseFantasyParams({})} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Fantasy rankings · 2027");
    // The chip beside the title (the After round select lists "Pre-season" too).
    expect(within(screen.getByRole("heading", { level: 1 }).parentElement!).getByText("Pre-season")).toBeInTheDocument();
    expect(screen.queryByText("Live")).toBeNull();
    expect(screen.getByText(/Sort by any column, filter by position, search by name/)).toBeInTheDocument();
    expect(screen.queryByText(/simulated seasons|Pre-season projection/)).toBeNull();
    expect(screen.getByRole("link", { name: "How the projections work" })).toHaveAttribute("href", "/about/fantasy");
  });

  test("live after a round: the chip says which", () => {
    render(<FantasyHeader season={2027} round={5} source="live" seasons={seasons} params={parseFantasyParams({})} />);
    expect(within(screen.getByRole("heading", { level: 1 }).parentElement!).getByText("After Round 5")).toBeInTheDocument();
  });

  test("a backtest season keeps its Backtest chip (its round is in the After round select)", () => {
    render(<FantasyHeader season={2026} round={2} source="backtest" seasons={seasons}
                          params={parseFantasyParams({ season: "2026" })} />);
    expect(screen.getByText("Backtest")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "After round" })).toHaveValue("2");
  });
});

describe("FantasySettings", () => {
  const props = (query: Record<string, string> = {}) => ({ params: parseFantasyParams(query) });
  const period = (query: Record<string, string> = {}) => ({
    params: parseFantasyParams(query), seasons, season: 2026, round: 2,
  });

  test("the Season view has an Export CSV link with the board's settings", () => {
    render(<FantasySettings params={parseFantasyParams({ season: "2027", position: "MID" })} />);
    expect(screen.getByRole("link", { name: "Export CSV" })).toHaveAttribute("href", "/fantasy/export?season=2027&position=MID");
  });

  test("a FLEX select (0-4) after FWD, and the league summary names FLEX only above 0", () => {
    const { unmount } = render(<FantasySettings {...props()} />);
    const flex = screen.getByRole("combobox", { name: "FLEX" });
    expect(within(flex).getAllByRole("option").map((o) => o.textContent)).toEqual(["0", "1", "2", "3", "4"]);
    expect(screen.getByText("10 teams, 2-3-1-2, INT 4")).toBeInTheDocument();
    unmount();
    render(<FantasySettings {...props({ flex: "1" })} />);
    expect(screen.getByText("10 teams, 2-3-1-2 +1 FLEX, INT 4")).toBeInTheDocument();
  });

  test("view, position links keep the other settings", () => {
    render(<FantasySettings {...props({ season: "2026", sort: "vorp" })} />);
    expect(screen.getByRole("link", { name: "This round" })).toHaveAttribute("href",
      "/fantasy?season=2026&view=round&sort=vorp");
    expect(screen.getByRole("link", { name: "DEF" })).toHaveAttribute("href",
      "/fantasy?season=2026&sort=vorp&position=DEF");
    expect(screen.getByRole("link", { name: "All" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("link", { name: "Season" })).toHaveAttribute("aria-current", "true");
  });

  test("a position link drops the show-all flag and the open player", () => {
    render(<FantasySettings {...props({ all: "1", player: "p1" })} />);
    expect(screen.getByRole("link", { name: "RUC" })).toHaveAttribute("href", "/fantasy?position=RUC");
  });

  test("selects navigate with the setting in the URL", async () => {
    const user = userEvent.setup();
    render(<><FantasySettings {...props({ season: "2026" })} /><FantasyPeriod {...period({ season: "2026" })} /></>);
    await user.selectOptions(screen.getByRole("combobox", { name: "Teams" }), "12");
    expect(push).toHaveBeenLastCalledWith("/fantasy?season=2026&league_size=12", { scroll: false });
    await user.selectOptions(screen.getByRole("combobox", { name: "Sort" }), "vorp");
    expect(push).toHaveBeenLastCalledWith("/fantasy?season=2026&sort=vorp", { scroll: false });
    await user.selectOptions(screen.getByRole("combobox", { name: "After round" }), "-1");
    expect(push).toHaveBeenLastCalledWith("/fantasy?season=2026&round=-1", { scroll: false });
    await user.selectOptions(screen.getByRole("combobox", { name: "Season" }), "2027");
    expect(push).toHaveBeenLastCalledWith("/fantasy?season=2027", { scroll: false });
  });

  test("backtest seasons are labelled and the round select lists stored rounds, earliest first", () => {
    render(<FantasyPeriod {...period({ season: "2026" })} />);
    expect(screen.getByRole("option", { name: "2026 (backtest)" })).toBeInTheDocument();
    const round = screen.getByRole("combobox", { name: "After round" });
    expect(within(round).getAllByRole("option").map((o) => o.textContent))
      .toEqual(["Pre-season", "Opening Round", "Round 1", "Round 2"]);
    expect(round).toHaveValue("2");
  });
});

test("the sort select has no AF projection; an old ?sort=af link sorts by season average", () => {
  render(<FantasySettings params={parseFantasyParams({ sort: "af" })} />);
  const sort = screen.getByRole("combobox", { name: "Sort" });
  expect(within(sort).getAllByRole("option").map((o) => o.textContent))
    .toEqual(["Season average", "Total", "VORP", "Last season", "100+ chance", "Games", "Next game"]);
  expect(sort).toHaveValue("avg");
});

test("the key says how to read the projected average only when the board carries chances of 100+", () => {
  const { unmount } = render(<FantasyKey board={board([row(0, { p_avg_100: 0.45 })])} />);
  expect(screen.getByRole("link", { name: "How to read it" })).toHaveAttribute("href", "/about/fantasy#hundred");
  unmount();
  render(<FantasyKey board={board([row(0, { p_avg_100: null })])} />);
  expect(screen.queryByRole("link", { name: "How to read it" })).toBeNull();
});

test("the key says nothing about AF projections or VORP", () => {
  render(<FantasyKey board={board([row(0)])} />);
  expect(screen.queryByText(/AF projection|projections yet|weren.t kept|replacement player/)).toBeNull();
});

test("a forced cut with no real drop is a tier like any other: just its number", () => {
  // 30 players 0.1 apart: the cap cuts after 25 with no real drop.
  const list = Array.from({ length: 30 }, (_, i) => row(i, { expected_season_avg: 100 - i * 0.1 }));
  render(<FantasyBoardTable board={board(list)} params={parseFantasyParams({})} />);
  const tiers = Array.from(document.querySelectorAll("[data-tier]"));
  expect(tiers.map((t) => t.textContent)).toEqual(["Tier 1", "Tier 2"]);
});

test("a long name shows initial + surname on phones (never an ellipsis), whole for assistive tech", () => {
  render(<FantasyBoardTable board={board([row(0, { name: "Jordan Dawson" }), row(1, { name: "Max Hall" })])}
                            params={parseFantasyParams({})} />);
  const name = screen.getByTitle("Jordan Dawson");
  // The short form is hidden from assistive tech: the row header reads the whole name.
  expect(screen.getByRole("rowheader", { name: /Jordan Dawson/ })).not.toHaveAccessibleName(/J\. Dawson/);
  expect(name.className).not.toMatch(/truncate/);
  expect(within(name).getByText("J. Dawson")).toHaveClass("sm:hidden");
  // A name that fits is printed once, whole.
  expect(screen.getByTitle("Max Hall").querySelector("[data-short-name]")).toBeNull();
  // The details toggle carries the whole name too.
  expect(screen.getByRole("link", { name: "Jordan Dawson: show details" })).toHaveAttribute("aria-expanded", "false");
});

describe("fix round 1", () => {
  test("the range scale is 20 to 140, widened only for rows on show that run past it", () => {
    // Rows beyond the top 100 have far lower ranges; they don't stretch the scale until all=1 shows them.
    const list = players(120).map((r, i) => (i >= 100 ? { ...r, season_avg_p10: 5, season_avg_p90: 30 } : r));
    const { unmount } = render(<FantasyBoardTable board={board(list)} params={parseFantasyParams({})} />);
    expect(document.querySelector("[data-scale]")).toHaveAttribute("data-scale", "20-140");
    unmount();
    render(<FantasyBoardTable board={board(list)} params={parseFantasyParams({ all: "1" })} />);
    expect(document.querySelector("[data-scale]")).toHaveAttribute("data-scale", "0-140");
  });

  test("no band is cut off: the lowest range still has its left end", () => {
    const list = [...players(40), row(99, { expected_season_avg: 30, season_avg_p10: 8, season_avg_p90: 60 })];
    render(<FantasyBoardTable board={board(list)} params={parseFantasyParams({})} />);
    expect(document.querySelector("[data-scale]")).toHaveAttribute("data-scale", "0-140");
    expect(document.querySelectorAll("[data-open-low]")).toHaveLength(0);
    expect(screen.getByRole("img", { name: "Season average 30.0, 10–90% outcome range 8 to 60" })).toBeInTheDocument();
  });

  test("a board of only fallback positions says so once, not per row", () => {
    const list = [row(0, { position_fallback: true }), row(1, { position_fallback: true })];
    render(<><FantasyKey board={board(list, { season: 2026 })} />
      <FantasyBoardTable board={board(list, { season: 2026 })} params={parseFantasyParams({})} /></>);
    expect(screen.queryAllByTitle(/team line-up/)).toHaveLength(0);
    expect(screen.getByText("2026 positions from team line-ups")).toBeInTheDocument();
  });

  test("a mixed board marks each fallback row and keys the mark", () => {
    const list = [row(0, { position_fallback: true }), row(1)];
    render(<><FantasyKey board={board(list)} />
      <FantasyBoardTable board={board(list)} params={parseFantasyParams({})} /></>);
    // One in the row's Pos cell, one in the key.
    expect(screen.getAllByTitle(/team line-up/)).toHaveLength(2);
    expect(screen.queryByText(/positions from team line-ups/)).toBeNull();
  });

  test("an old ?sort=af link tiers and marks the average", () => {
    render(<FantasyBoardTable board={board(players(30))} params={parseFantasyParams({ sort: "af" })} />);
    expect(screen.getByRole("columnheader", { name: /season average/ })).toHaveAttribute("aria-sort", "descending");
    expect(Array.from(document.querySelectorAll("[data-tier]")).map((t) => t.textContent))
      .toEqual(["Tier 1", "Tier 2"]);
  });

  test("missing values are em dashes", () => {
    render(<FantasyBoardTable board={board([row(0, { expected_season_avg: null, season_avg_p10: null,
      season_avg_p90: null, chance_next: null })])} params={parseFantasyParams({})} />);
    const r = bodyRows()[0];
    expect(within(r).getAllByText("—").length).toBeGreaterThanOrEqual(3); // avg, range, next game
    expect(within(r).queryByText("–")).toBeNull();
  });
});

describe("sortable column heads", () => {
  test("Avg, Games, Total, VORP and Next game each link to their sort, keeping the settings", () => {
    render(<FantasyBoardTable board={board([row(0), row(1)])} params={parseFantasyParams({ mid: "4" })} />);
    expect(screen.getByRole("link", { name: "Sort by expected games" })).toHaveAttribute("href", "/fantasy?sort=games&mid=4");
    expect(screen.getByRole("link", { name: "Sort by season total" })).toHaveAttribute("href", "/fantasy?sort=total&mid=4");
    expect(screen.getByRole("link", { name: "Sort by VORP" })).toHaveAttribute("href", "/fantasy?sort=vorp&mid=4");
    expect(screen.getByRole("link", { name: "Sort by chance of playing the next game" }))
      .toHaveAttribute("href", "/fantasy?sort=next&mid=4");
    // The active sort (the default, season average) is marked on its head.
    expect(screen.getByRole("link", { name: "Sort by season average, highest first" })).toHaveTextContent("Proj avg▼");
  });

  test("games and next-game sorts order highest first, with no tier rules", () => {
    const list = [row(0, { chance_next: 0.5 }), row(1, { chance_next: 0.95 }), row(2, { chance_next: null })];
    render(<FantasyBoardTable board={board(list)} params={parseFantasyParams({ sort: "next" })} />);
    expect(bodyRows().map((r) => r.getAttribute("data-player"))).toEqual(["Player 1", "Player 0", "Player 2"]);
    expect(Array.from(document.querySelectorAll("[data-tier]")).map((t) => t.textContent))
      .toEqual(["No chance of playing the next game"]);
    expect(screen.getByRole("columnheader", { name: /next game, highest first/ }))
      .toHaveAttribute("aria-sort", "descending");
  });
});


describe("player search", () => {
  test("matches every word, ignoring case and accents", () => {
    expect(matchesSearch("Nick Daicos", "daic")).toBe(true);
    expect(matchesSearch("Nick Daicos", "nick dai")).toBe(true);
    expect(matchesSearch("Nick Daicos", "josh dai")).toBe(false);
    expect(matchesSearch("Zoë Smith", "zoe")).toBe(true);
    expect(matchesSearch("Anyone", undefined)).toBe(true);
    expect(parseFantasyParams({ q: "  daicos " }).q).toBe("daicos");
    expect(parseFantasyParams({ q: "   " }).q).toBeUndefined();
  });

  test("the board shows every match at its overall rank, past the top 100, and says how many", () => {
    const list = players(150).map((r, i) => (i === 3 || i === 120 ? { ...r, name: `Daicos ${i}` } : r));
    render(<FantasyBoardTable board={board(list)} params={parseFantasyParams({ q: "daicos" })} />);
    const rows = bodyRows();
    expect(rows.map((r) => r.getAttribute("data-player"))).toEqual(["Daicos 3", "Daicos 120"]);
    expect(within(rows[1]).getByText("121")).toBeInTheDocument();                  // his rank on the whole board
    expect(screen.getByRole("status")).toHaveTextContent("2 players match “daicos”");
    expect(screen.getByRole("link", { name: "Clear search" })).toHaveAttribute("href", "/fantasy");
    expect(screen.queryByRole("link", { name: /Show all/ })).toBeNull();
  });

  test("no match says so", () => {
    render(<FantasyBoardTable board={board(players(5))} params={parseFantasyParams({ q: "zzz" })} />);
    expect(bodyRows()).toHaveLength(0);
    expect(screen.getByRole("status")).toHaveTextContent("No players match “zzz”");
  });

  test("typing updates the URL in place after a pause; an outside clear empties the box", () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(<FantasySettings params={parseFantasyParams({ sort: "vorp" })} />);
      const box = screen.getByRole("searchbox", { name: "Search players" });
      fireEvent.change(box, { target: { value: "Daic" } });
      expect(replace).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(250));
      expect(replace).toHaveBeenCalledWith("/fantasy?sort=vorp&q=Daic", { scroll: false });
      rerender(<FantasySettings params={parseFantasyParams({ sort: "vorp", q: "Daic" })} />);
      expect(box).toHaveValue("Daic");
      rerender(<FantasySettings params={parseFantasyParams({ sort: "vorp" })} />);           // Clear search
      expect(box).toHaveValue("");
      act(() => vi.advanceTimersByTime(500));
      expect(replace).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  test("the clear button is the site's cross, shown only with text, and empties the box", () => {
    render(<FantasySettings params={parseFantasyParams({})} />);
    const box = screen.getByRole("searchbox", { name: "Search players" });
    expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();
    fireEvent.change(box, { target: { value: "dai" } });
    const clear = screen.getByRole("button", { name: "Clear search" });
    expect(clear.querySelector("svg")).not.toBeNull();
    fireEvent.click(clear);
    expect(box).toHaveValue("");
    expect(box).toHaveFocus();
  });

  test("This round's player list has the position filter and search; by game has neither", () => {
    const { unmount } = render(<FantasySettings params={parseFantasyParams({ view: "round" })} />);
    expect(screen.getByRole("link", { name: "Players" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("link", { name: "By game" })).toHaveAttribute("href", "/fantasy?view=round&layout=games");
    expect(screen.getByRole("searchbox")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "MID" })).toHaveAttribute("href", "/fantasy?view=round&position=MID");
    expect(screen.queryByRole("combobox", { name: "Sort" })).toBeNull();
    unmount();
    render(<FantasySettings params={parseFantasyParams({ view: "round", layout: "games" })} />);
    expect(screen.getByRole("link", { name: "By game" })).toHaveAttribute("aria-current", "true");
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("link", { name: "MID" })).toBeNull();
  });
});

test("This round's round select lists rounds earliest first, still on the chosen round", () => {
  render(<FantasyRoundPeriod params={parseFantasyParams({ view: "round" })} seasons={seasons} season={2026} game={23}
                             rounds={[{ round_number: 23, round_name: "Round 23" }, { round_number: 0,
                               round_name: "Opening Round" }, { round_number: 1, round_name: "Round 1" }]} />);
  const select = screen.getByRole("combobox", { name: "Round" });
  expect(within(select).getAllByRole("option").map((o) => o.textContent))
    .toEqual(["Opening Round", "Round 1", "Round 23"]);
  expect(select).toHaveValue("23");
});

describe("draft rows", () => {
  const draft = (taken: string[] = [], tags: [string, string[]][] = []) => ({
    taken: new Set(taken), tags: new Map(tags),
    actions: (r: FantasyPlayerRow) => <button type="button">Taken {r.name}</button>,
  });

  test("taken rows are struck through and unranked; ranks count available players", () => {
    const list = players(5);
    render(<FantasyBoardTable board={board(list)} rows={list} params={parseFantasyParams({})} draft={draft(["p1"])} />);
    const rows = bodyRows();
    expect(rows[1]).toHaveAttribute("data-status", "taken");
    expect(within(rows[1]).queryByText("2")).toBeNull();
    expect(within(rows[2]).getByText("2")).toBeInTheDocument();
  });

  test("tags and actions render in the player cell", () => {
    const list = players(3);
    render(<FantasyBoardTable board={board(list)} rows={list} params={parseFantasyParams({})}
                              draft={draft([], [["p0", ["Best MID"]]])} />);
    expect(within(bodyRows()[0]).getByText("Best MID")).toHaveAttribute("data-tag");
    expect(within(bodyRows()[0]).getByRole("button", { name: "Taken Player 0" })).toBeInTheDocument();
  });

  test("rows replaces board.players", () => {
    const list = players(5);
    render(<FantasyBoardTable board={board(list)} rows={list.slice(0, 2)} params={parseFantasyParams({})} />);
    expect(bodyRows()).toHaveLength(2);
  });
});

test("Draft mode: On switches it on with VORP sort, Off switches it off keeping the sort", () => {
  const { unmount } = render(<FantasySettings params={parseFantasyParams({})} />);
  const group = () => within(screen.getByRole("group", { name: "Draft mode" }));
  expect(group().getByRole("link", { name: "On" })).toHaveAttribute("href", "/fantasy?sort=vorp&draft=1");
  expect(group().getByRole("link", { name: "Off" })).toHaveAttribute("aria-current", "true");
  unmount();
  render(<FantasySettings params={parseFantasyParams({ draft: "1", sort: "total" })} />);
  expect(group().getByRole("link", { name: "Off" })).toHaveAttribute("href", "/fantasy?sort=total");
  expect(group().getByRole("link", { name: "On" })).toHaveAttribute("aria-current", "true");
  expect(screen.getByRole("navigation", { name: "View" })).toBeInTheDocument();
});

test("draft mode: Games and Next game heads are not sort links; Sort shows the effective sort", () => {
  const list = players(3);
  const { unmount } = render(<FantasyBoardTable board={board(list)} params={parseFantasyParams({ draft: "1", sort: "vorp" })} />);
  expect(screen.queryByRole("link", { name: /Sort by expected games/ })).toBeNull();
  expect(screen.queryByRole("link", { name: /Sort by chance of playing/ })).toBeNull();
  expect(screen.getByRole("link", { name: /Sort by VORP/ })).toBeInTheDocument();
  unmount();
  render(<FantasySettings params={parseFantasyParams({ draft: "1", sort: "games" })} />);
  expect(screen.getByRole("combobox", { name: "Sort" })).toHaveValue("vorp");
});

test("VORP basis is a league setting outside and inside draft mode", async () => {
  const user = userEvent.setup();
  const { unmount } = render(<FantasySettings params={parseFantasyParams({})} />);
  await user.selectOptions(screen.getByRole("combobox", { name: "VORP basis" }), "game");
  expect(push).toHaveBeenCalledWith("/fantasy?basis=game", { scroll: false });
  unmount();
  render(<FantasySettings params={parseFantasyParams({ draft: "1", basis: "game" })} />);
  expect(screen.getByRole("combobox", { name: "VORP basis" })).toHaveValue("game");
});

test("the interchange select is labelled INT and the basis option reads Per game played", () => {
  render(<FantasySettings params={parseFantasyParams({})} />);
  expect(screen.getByRole("combobox", { name: "INT" })).toBeInTheDocument();
  expect(screen.queryByRole("combobox", { name: "Bench" })).toBeNull();
  expect(screen.getByRole("option", { name: "Per game played" })).toBeInTheDocument();
});

test("the 100+ column shows when the board has chances, and not before", () => {
  const params = parseFantasyParams(new URLSearchParams());
  const { rerender } = render(<FantasyBoardTable params={params} board={board([row(0, { p_avg_100: 0.64 }), row(1, { p_avg_100: null })])} />);
  expect(screen.getByRole("columnheader", { name: /averaging 100/ })).toBeInTheDocument();
  expect(within(bodyRows()[0]).getByText("64%")).toBeInTheDocument();
  rerender(<FantasyBoardTable params={params} board={board([row(0), row(1)])} />);
  expect(screen.queryByRole("columnheader", { name: /averaging 100/ })).toBeNull();
});
