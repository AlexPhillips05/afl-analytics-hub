import { render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { TrendsTable } from "@/components/trends-table";
import type { TrendBoard, TrendRow } from "@/lib/api";
import { formatGap, parseTrendsParams } from "@/lib/trends";

const row = (i: number, over: Partial<TrendRow> = {}): TrendRow => ({
  rank: i, player_id: `p${i}`, name: `Player ${i}`, team: "Footscray", positions: ["MID"], games: 9,
  season_value: 80, recent_value: 95, gap: 15, impact: 6.2, unusual: 2,
  drivers: [{ measure: "cba_share", season: 0.12, recent: 0.58 }], projected_avg: 88,
  prior_games: 0, last_round: 6, games_missed: 0, ...over,
});
const board = (rows: TrendRow[], over: Partial<TrendBoard> = {}): TrendBoard => ({
  season: 2027, round: 6, source: "live", window: 5, view: "movers", measure: null, direction: "up",
  ranking: "impact", total: rows.length, rows, ...over,
});
const bodyRows = () => screen.getAllByRole("row").filter((r) => r.hasAttribute("data-player"));

describe("TrendsTable", () => {
  test("movers rows: driver, values, model cue and the lasting impact in fluoro", () => {
    render(<TrendsTable board={board([row(1), row(2, { projected_avg: 70, impact: 3 })])}
                        params={parseTrendsParams({})} />);
    const [first, second] = bodyRows();
    expect(within(first).getAllByRole("cell")[2]).toHaveTextContent("CBA share 12% → 58%");
    expect(within(first).getByText("+6.2")).toHaveClass("bg-marker");
    expect(within(first).getByText("model agrees")).toBeInTheDocument();
    expect(within(second).getByText(/doesn.t/i)).toBeInTheDocument();
    expect(within(first).getByRole("link", { name: "Player 1" }))
      .toHaveAttribute("href", "/fantasy?season=2027&round=6&player=p1");
    expect(screen.getAllByText("Western Bulldogs", { exact: false }).length).toBeGreaterThan(0);
    expect(screen.queryByText("Footscray", { exact: false })).toBeNull();   // never "Footscray"
  });

  test("size ranking: no fluoro, says so", () => {
    render(<TrendsTable board={board([row(1, { impact: null, unusual: 3.4 })], { ranking: "size", round: -1 })}
                        params={parseTrendsParams({})} />);
    expect(screen.getByText(/ranked by size of change/i)).toBeInTheDocument();
    expect(document.querySelector(".bg-marker")).toBeNull();
  });

  test("measure view shows from → to and the gap; Show more appears when more rows exist", () => {
    render(<TrendsTable board={board([row(1, { season_value: 0.1, recent_value: 0.5, gap: 0.4 })],
                                     { view: "role", measure: "cba_share", ranking: "gap", total: 45 })}
                        params={parseTrendsParams({ view: "role" })} />);
    expect(screen.getByText("+40")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /show more/i })).toHaveAttribute(
      "href", "/fantasy/trends?view=role&limit=60");
  });

  test("an empty list says why", () => {
    render(<TrendsTable board={board([])} params={parseTrendsParams({})} />);
    expect(screen.getByText(/no players are trending up/i)).toBeInTheDocument();
  });

  test("size ranking reads in multiples and keeps acronyms cased", () => {
    render(<TrendsTable board={board([row(1, { impact: null, unusual: 13.14 })], { ranking: "size" })}
                        params={parseTrendsParams({})} />);
    expect(screen.getByText("13.1×")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Size of change" })).toBeInTheDocument();
    expect(screen.getByText(/how far each player's last 5 games moved from his season average/i)).toBeInTheDocument();
    expect(screen.getByRole("table", { name: /biggest movers/i })).toBeInTheDocument();
  });

  test("measure views: Games column, order, CBA cased, impact hidden when null", () => {
    const rows = [row(1, { impact: null, season_value: 0.1, recent_value: 0.5, gap: 0.4, games: 11 })];
    render(<TrendsTable board={board(rows, { view: "role", measure: "cba_share", ranking: "gap" })}
                        params={parseTrendsParams({ view: "role" })} />);
    const heads = screen.getAllByRole("columnheader").map((h) => h.textContent);
    expect(heads).toEqual(["#", "Player", "Positions", "Change (% points)", "Season: CBA share", "Last 5", "Games", "Projected avg"]);
    expect(screen.getByText("Ranked by the change in CBA share: last 5 games against the season, in percentage points. 37% → 64% is +27 percentage points.")).toBeInTheDocument();
    expect(within(bodyRows()[0]).getByText("11")).toBeInTheDocument();
  });

  test("measure views show the impact column when the model has a call", () => {
    render(<TrendsTable board={board([row(1)], { view: "points", measure: "fantasy_points", ranking: "impact" })}
                        params={parseTrendsParams({ view: "points" })} />);
    expect(screen.getAllByRole("columnheader").at(-1)).toHaveTextContent("Lasting impact");
  });

  test("movers column order puts the driver and ranking straight after the player", () => {
    render(<TrendsTable board={board([row(1)])} params={parseTrendsParams({})} />);
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(
      ["#", "Player", "Positions", "Driver", "Lasting impact", "Season avg", "Last 5", "Projected avg"]);
  });

  test("filtered empty states name the filter and link to clear it", () => {
    const { unmount } = render(<TrendsTable board={board([])} params={parseTrendsParams({ q: "zzzz" })} />);
    expect(screen.getByText("No player matching “zzzz” is trending up")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /clear the search/i })).toHaveAttribute("href", "/fantasy/trends");
    unmount();
    render(<TrendsTable board={board([])} params={parseTrendsParams({ position: "RUC" })} />);
    expect(screen.getByText("No RUC players are trending up")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /all positions/i })).toHaveAttribute("href", "/fantasy/trends");
  });

  test("last played note shows in season for a player who missed the club's latest game", () => {
    render(<TrendsTable board={board([row(1, { games_missed: 2, last_round: 7 }), row(2)])}
                        params={parseTrendsParams({})} />);
    const [first, second] = bodyRows();
    expect(within(first).getByText("Last played Round 7")).toBeInTheDocument();
    expect(within(second).queryByText(/last played/i)).toBeNull();
  });

  test("no last played note pre-season", () => {
    render(<TrendsTable board={board([row(1, { games_missed: 3, last_round: 24 })], { round: -1, ranking: "size" })}
                        params={parseTrendsParams({})} />);
    expect(screen.queryByText(/last played/i)).toBeNull();
  });

  test("positions have their own column after Player from 640px, and sit under the name on phones", () => {
    render(<TrendsTable board={board([row(1, { positions: ["MID", "FWD"] })])} params={parseTrendsParams({})} />);
    const cells = within(bodyRows()[0]).getAllByRole("cell");
    expect(cells[1]).toHaveTextContent("MID");
    expect(cells[1]).toHaveTextContent("FWD");
    expect(cells[1]).toHaveClass("max-sm:hidden");
    const phone = within(bodyRows()[0]).getByRole("rowheader").querySelector("[data-phone-positions]");
    expect(phone).toHaveTextContent("MIDFWD");
    expect(phone).toHaveClass("sm:hidden");
  });

  test("early-season caption when baselines include last season's games", () => {
    const { unmount } = render(<TrendsTable board={board([row(1, { prior_games: 4 })])} params={parseTrendsParams({})} />);
    expect(screen.getByText(/season average includes his last games of 2026 until he has 8 games this season/i))
      .toBeInTheDocument();
    expect(screen.getByText(/most meaningful once players have about 8 games/i)).toBeInTheDocument();
    unmount();
    render(<TrendsTable board={board([row(1)])} params={parseTrendsParams({})} />);
    expect(screen.queryByText(/early season/i)).toBeNull();
  });

  test("movers caption explains lasting impact and what is listed", () => {
    render(<TrendsTable board={board([row(1)])} params={parseTrendsParams({})} />);
    expect(screen.getByText(/expected change in his fantasy average over the next 5 games/i)).toBeInTheDocument();
    expect(screen.getByText(/includes the usual drift toward typical scoring/i)).toBeInTheDocument();
    expect(screen.getByText(/worth at least a point/i)).toBeInTheDocument();
  });

  test("in-season empty state", () => {
    render(<TrendsTable board={board([])} params={parseTrendsParams({})} />);
    expect(screen.getByText("Trends start from a player's 3rd game.")).toBeInTheDocument();
  });

  test("gap formatting", () => {
    expect(formatGap("time_on_ground", -6.4)).toBe("−6");
    expect(formatGap("goals", 0.75)).toBe("+0.8");
    expect(formatGap("disposals", null)).toBe("—");
  });
});
