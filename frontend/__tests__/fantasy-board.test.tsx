import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { FantasyBoardTable, FantasyHeader, FantasyKey } from "@/components/fantasy-board";
import { FantasyPeriod, FantasySettings } from "@/components/fantasy-settings";
import type { FantasyBoard, FantasyPlayerRow, FantasySeason } from "@/lib/api";
import { parseFantasyParams } from "@/lib/fantasy";
import { team } from "@/lib/teams";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
beforeEach(() => push.mockClear());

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
    expect(tiers.map((t) => t.textContent)).toEqual(["Tier 1 · 110–108", "Tier 2 · 103–99 · drop 5.2"]);
    // The second tier starts at the 11th player.
    const second = tiers[1].closest("tbody")!;
    expect(within(second).getAllByRole("row")[1]).toHaveAttribute("data-player", "Player 10");
  });

  test("AF sort orders by AF projection client-side, missing AF last as a dash", () => {
    const list = [
      row(0, { af_proj_avg: null }),
      row(1, { af_proj_avg: 80 }),
      row(2, { af_proj_avg: 95.4, af_status: "injured" }),
    ];
    render(<FantasyBoardTable board={board(list)} params={parseFantasyParams({ sort: "af" })} />);
    const rows = bodyRows();
    expect(rows.map((r) => r.getAttribute("data-player"))).toEqual(["Player 2", "Player 1", "Player 0"]);
    expect(within(rows[0]).getByText("95.4")).toBeInTheDocument();
    expect(within(rows[2]).getByText("—")).toBeInTheDocument();
    expect(screen.getAllByText("Injured")).toHaveLength(1);
    expect(within(rows[0]).getByText("Injured")).toBeInTheDocument();
  });

  test("the fallback position mark only where positions are ours", () => {
    render(<FantasyBoardTable board={board([row(0, { position_fallback: true }), row(1)])}
                              params={parseFantasyParams({})} />);
    const rows = bodyRows();
    expect(within(rows[0]).getByTitle(/team line-up/)).toBeInTheDocument();
    expect(within(rows[1]).queryByTitle(/team line-up/)).toBeNull();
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
    expect(screen.getByRole("img", { name: "Season average 104.9, 10–90% range 87 to 123" })).toBeInTheDocument();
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

  test("player names link to their panel, keeping the settings", () => {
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
  test("live chip and pre-season subline", () => {
    render(<FantasyHeader season={2027} round={-1} source="live" seasons={seasons}
                          params={parseFantasyParams({})} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Fantasy · 2027");
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(screen.queryByText("Backtest")).toBeNull();
    expect(screen.getByText(/Pre-season projection/)).toHaveTextContent(/2,000 simulated seasons/);
  });

  test("backtest chip and the as-of round", () => {
    render(<FantasyHeader season={2026} round={2} source="backtest" seasons={seasons}
                          params={parseFantasyParams({ season: "2026" })} />);
    expect(screen.getByText("Backtest")).toBeInTheDocument();
    expect(screen.getByText(/After Round 2/)).toBeInTheDocument();
  });
});

describe("FantasySettings", () => {
  const props = (query: Record<string, string> = {}) => ({ params: parseFantasyParams(query) });
  const period = (query: Record<string, string> = {}) => ({
    params: parseFantasyParams(query), seasons, season: 2026, round: 2,
  });

  test("view, position links keep the other settings", () => {
    render(<FantasySettings {...props({ season: "2026", sort: "vorp" })} />);
    expect(screen.getByRole("link", { name: "This round" })).toHaveAttribute("href",
      "/fantasy?season=2026&view=round&sort=vorp");
    expect(screen.getByRole("link", { name: "DEF" })).toHaveAttribute("href",
      "/fantasy?season=2026&sort=vorp&position=DEF");
    expect(screen.getByRole("link", { name: "All" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("link", { name: "Rankings" })).toHaveAttribute("aria-current", "true");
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
    await user.selectOptions(screen.getByRole("combobox", { name: "Sort" }), "af");
    expect(push).toHaveBeenLastCalledWith("/fantasy?season=2026&sort=af", { scroll: false });
    await user.selectOptions(screen.getByRole("combobox", { name: "After round" }), "-1");
    expect(push).toHaveBeenLastCalledWith("/fantasy?season=2026&round=-1", { scroll: false });
    await user.selectOptions(screen.getByRole("combobox", { name: "Season" }), "2027");
    expect(push).toHaveBeenLastCalledWith("/fantasy?season=2027", { scroll: false });
  });

  test("backtest seasons are labelled and the round select lists stored rounds", () => {
    render(<FantasyPeriod {...period({ season: "2026" })} />);
    expect(screen.getByRole("option", { name: "2026 (backtest)" })).toBeInTheDocument();
    const round = screen.getByRole("combobox", { name: "After round" });
    expect(within(round).getAllByRole("option").map((o) => o.textContent))
      .toEqual(["Round 2", "Round 1", "Opening Round", "Pre-season"]);
    expect(round).toHaveValue("2");
  });
});

test("AF sort with no AF projections says so", () => {
  render(<FantasyBoardTable board={board([row(0), row(1)])} params={parseFantasyParams({ sort: "af" })} />);
  expect(screen.getByText(/hasn.t published its 2027 projections yet, so the board keeps/)).toBeInTheDocument();
});

describe("no AF projections on the board", () => {
  test("drops the AF column, and the key says why (live: not published yet)", () => {
    const list = [row(0), row(1)];
    render(<><FantasyBoardTable board={board(list)} params={parseFantasyParams({})} />
      <FantasyKey params={parseFantasyParams({})} board={board(list)} /></>);
    expect(screen.queryByRole("columnheader", { name: /AF proj/ })).toBeNull();
    expect(screen.getByText(/AFL Fantasy hasn.t published its 2027 projections yet/)).toBeInTheDocument();
  });
  test("backtest seasons: not kept", () => {
    const b = board([row(0)], { season: 2025, source: "backtest" });
    render(<FantasyKey params={parseFantasyParams({})} board={b} />);
    expect(screen.getByText(/AFL Fantasy.s projections weren.t kept for 2025/)).toBeInTheDocument();
  });
  test("with any AF projection the column stays and the key says nothing", () => {
    const list = [row(0, { af_proj_avg: 90 }), row(1)];
    render(<><FantasyBoardTable board={board(list)} params={parseFantasyParams({})} />
      <FantasyKey params={parseFantasyParams({})} board={board(list)} /></>);
    expect(screen.getByRole("columnheader", { name: /AF proj/ })).toBeInTheDocument();
    expect(screen.queryByText(/projections yet/)).toBeNull();
  });
  test("the sort select leaves out AF projection", () => {
    render(<FantasySettings params={parseFantasyParams({ sort: "af" })} af={false} />);
    const sort = screen.getByRole("combobox", { name: "Sort" });
    expect(within(sort).getAllByRole("option").map((o) => o.textContent))
      .toEqual(["Season average", "Total", "VORP"]);
    expect(sort).toHaveValue("avg");
  });
});

test("a forced cut with no real drop is a soft rule, captioned so", () => {
  // 30 players 0.1 apart: the cap cuts after 25 with no real drop.
  const list = Array.from({ length: 30 }, (_, i) => row(i, { expected_season_avg: 100 - i * 0.1 }));
  render(<FantasyBoardTable board={board(list)} params={parseFantasyParams({})} />);
  const tiers = Array.from(document.querySelectorAll("[data-tier]"));
  expect(tiers.map((t) => t.textContent)).toEqual(["Tier 1 · 100.0–97.6", "Tier 2 · 97.5–97.1 · no clear drop"]);
  expect(tiers[1]).toHaveAttribute("data-tier", "soft");
  expect(tiers[0]).toHaveAttribute("data-tier", "");
});

test("a long name shows initial + surname on phones (never an ellipsis), whole for assistive tech", () => {
  render(<FantasyBoardTable board={board([row(0, { name: "Jordan Dawson" }), row(1, { name: "Max Hall" })])}
                            params={parseFantasyParams({})} />);
  const link = screen.getByRole("link", { name: /Jordan Dawson/ });
  // The short form is hidden from assistive tech: the link's name is the whole name.
  expect(link).not.toHaveAccessibleName(/J\. Dawson/);
  expect(link).toHaveAttribute("title", "Jordan Dawson");
  expect(link.className).not.toMatch(/truncate/);
  expect(within(link).getByText("J. Dawson")).toHaveClass("sm:hidden");
  // A name that fits is printed once, whole.
  const short = screen.getByRole("link", { name: /Max Hall/ });
  expect(short.querySelector("[data-short-name]")).toBeNull();
});

describe("fix round 1", () => {
  test("the range scale comes from the rows on show", () => {
    // Rows beyond the top 100 have far lower ranges; they don't stretch the scale until all=1 shows them.
    const list = players(120).map((r, i) => (i >= 100 ? { ...r, season_avg_p10: 5, season_avg_p90: 30 } : r));
    const { unmount } = render(<FantasyBoardTable board={board(list)} params={parseFantasyParams({})} />);
    expect(document.querySelector("[data-scale]")).toHaveAttribute("data-scale", "70-130");
    unmount();
    render(<FantasyBoardTable board={board(list)} params={parseFantasyParams({ all: "1" })} />);
    expect(document.querySelector("[data-scale]")).toHaveAttribute("data-scale", "0-130");
  });

  test("a band below the scale has an open left end", () => {
    const list = [...players(40), row(99, { expected_season_avg: 70, season_avg_p10: 20, season_avg_p90: 90 })];
    render(<FantasyBoardTable board={board(list)} params={parseFantasyParams({})} />);
    expect(document.querySelectorAll("[data-open-low]")).toHaveLength(1);
    expect(screen.getByRole("img", { name: "Season average 70.0, 10–90% range 20 to 90" })).toBeInTheDocument();
  });

  test("a board of only fallback positions says so once, not per row", () => {
    const list = [row(0, { position_fallback: true }), row(1, { position_fallback: true })];
    render(<><FantasyKey params={parseFantasyParams({})} board={board(list, { season: 2026 })} />
      <FantasyBoardTable board={board(list, { season: 2026 })} params={parseFantasyParams({})} /></>);
    expect(screen.queryAllByTitle(/team line-up/)).toHaveLength(0);
    expect(screen.getByText("Positions for 2026 come from team line-ups")).toBeInTheDocument();
  });

  test("a mixed board marks each fallback row and keys the mark", () => {
    const list = [row(0, { position_fallback: true }), row(1)];
    render(<><FantasyKey params={parseFantasyParams({})} board={board(list)} />
      <FantasyBoardTable board={board(list)} params={parseFantasyParams({})} /></>);
    // One in the row, one in the key.
    expect(screen.getAllByTitle(/team line-up/)).toHaveLength(2);
    expect(screen.queryByText(/come from team line-ups/)).toBeNull();
  });

  test("AF sort without AF data tiers and marks the average", () => {
    render(<FantasyBoardTable board={board(players(30))} params={parseFantasyParams({ sort: "af" })} />);
    expect(screen.getByRole("columnheader", { name: /Avg/ })).toHaveAttribute("aria-sort", "descending");
    expect(screen.queryByRole("columnheader", { name: /AF proj/ })).toBeNull();
    expect(Array.from(document.querySelectorAll("[data-tier]")).map((t) => t.textContent))
      .toEqual(["Tier 1 · 110–108", "Tier 2 · 103–99 · drop 5.2"]);
  });

  test("missing values are em dashes", () => {
    render(<FantasyBoardTable board={board([row(0, { expected_season_avg: null, season_avg_p10: null,
      season_avg_p90: null, chance_next: null })])} params={parseFantasyParams({})} />);
    const r = bodyRows()[0];
    expect(within(r).getAllByText("—").length).toBeGreaterThanOrEqual(3); // avg, range, next game (no AF column)
    expect(within(r).queryByText("–")).toBeNull();
  });
});
