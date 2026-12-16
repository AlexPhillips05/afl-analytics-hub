import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { FantasyBoardTable } from "@/components/fantasy-board";
import { FantasyHistoryChart } from "@/components/fantasy-history-chart";
import { FantasyRoundStrip } from "@/components/fantasy-round-strip";
import { FantasyWorking } from "@/components/fantasy-working";
import type {
  FantasyBoard, FantasyEstimate, FantasyGameRow, FantasyHistoryRow, FantasyPlayerDetail, FantasyPlayerRow,
  FantasyRoundRow,
} from "@/lib/api";
import { historyGeometry, parseFantasyParams, stripCells } from "@/lib/fantasy";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
beforeEach(() => push.mockClear());

const row = (i: number, over: Partial<FantasyPlayerRow> = {}): FantasyPlayerRow => ({
  player_id: `p${i}`, name: `Player ${i}`, team: "Carlton", positions: ["MID"], position_fallback: false,
  games_so_far: 0, avg_so_far: null, expected_games_remaining: 19.4, expected_rest_avg: 100 - i,
  expected_season_avg: 100 - i, expected_season_total: 1900 - i * 4, season_avg_p10: 85 - i,
  season_avg_p90: 115 - i, season_total_p10: 1500, season_total_p90: 2300, chance_next: 0.92,
  af_proj_avg: null, af_status: null, ppr: 90, vorp: 12 - i, vorp_position: "MID", rank: i + 1, ...over,
});

const board = (list: FantasyPlayerRow[], over: Partial<FantasyBoard> = {}): FantasyBoard => ({
  season: 2027, round: -1, source: "live", remaining_rounds: 24,
  settings: { league_size: 10, def: 2, mid: 3, ruc: 1, fwd: 2, bench: 4, sort: "avg" }, players: list, ...over,
});

const stats = {
  kicks: 18.12, handballs: 11.75, marks: 3.9, tackles: 4.8, frees_for: 1.0, frees_against: 1.07, hitouts: 0.05,
  goals: 0.44, behinds: 0.37,
};

const estimate = (over: Partial<FantasyEstimate> = {}): FantasyEstimate => ({
  fixture_id: "f1", player_id: null, name: null, status: "selected", position: null, expected_tog: 84.6,
  expected_score: 109.6, p10: 76, p50: 105, p90: 137, stats, team: null, start_time: "2027-03-17T08:30:00Z",
  opponent: "Footscray", ...over,
});

const round = (r: number, over: Partial<FantasyRoundRow> = {}): FantasyRoundRow => ({
  round: r, bye: false, fixture_id: `f${r}`, opponent: "Carlton", chance_of_playing: 0.92, expected_score: 98.4,
  score_sd: 25, ...over,
});

const history = (after: number, avg: number): FantasyHistoryRow => ({
  after_round: after, expected_season_avg: avg, season_avg_p10: avg - 15, season_avg_p90: avg + 15,
  expected_games_remaining: 20,
});

const game = (r: number, points: number | null): FantasyGameRow => ({
  round: r, date: "2026-03-14", fantasy_points: points, time_on_ground: 85, opponent: "Footscray",
});

const detail = (over: Partial<FantasyPlayerDetail> = {}): FantasyPlayerDetail => ({
  season: 2027, player_id: "p3", rounds: [round(1), round(2, { bye: true, opponent: null, fixture_id: null,
    chance_of_playing: 0, expected_score: null })],
  history: [history(-1, 100)], games: [], next_game: estimate(), ...over,
});

describe("opening a player", () => {
  test("by URL renders the panel under that player's row, the name link closing it", () => {
    const params = parseFantasyParams({ player: "p3", sort: "vorp" });
    render(<FantasyBoardTable board={board([0, 1, 2, 3, 4].map((i) => row(i)))} params={params} detail={detail()} />);
    const rows = screen.getAllByRole("row");
    const at = rows.findIndex((r) => r.getAttribute("data-player") === "Player 3");
    expect(rows[at + 1]).toHaveAttribute("data-panel", "p3");
    expect(document.querySelectorAll("[data-panel]")).toHaveLength(1);
    const link = within(rows[at]).getByRole("link", { name: /Player 3/ });
    expect(link).toHaveAttribute("aria-expanded", "true");
    expect(link).toHaveAttribute("href", "/fantasy?sort=vorp");
    // Other names still open their own player, keeping the settings.
    expect(screen.getByRole("link", { name: /Player 1/ })).toHaveAttribute("href", "/fantasy?sort=vorp&player=p1");
  });

  test("the close control and Escape drop player from the URL and return focus to the row's link", () => {
    const params = parseFantasyParams({ player: "p3", sort: "vorp" });
    render(<FantasyBoardTable board={board([0, 1, 2, 3].map((i) => row(i)))} params={params} detail={detail()} />);
    expect(screen.getByRole("link", { name: /Close/ })).toHaveAttribute("href", "/fantasy?sort=vorp");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(push).toHaveBeenCalledWith("/fantasy?sort=vorp", { scroll: false });
    expect(screen.getByRole("link", { name: /Player 3/ })).toHaveFocus();
  });

  test("before his first game, the season block shows last season's scores (no projection line)", () => {
    const previous = detail({ season: 2026, history: [], games: [game(1, 98), game(2, 112)] });
    render(<FantasyBoardTable board={board([row(0), row(3)])} params={parseFantasyParams({ player: "p3" })}
                              detail={{ ...detail(), previous }} />);
    expect(screen.getByRole("heading", { level: 3, name: "2026 season" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 3, name: "Season so far" })).toBeNull();
    expect(screen.getByRole("img", { name: /His 2026 scores by round; 2 games played, averaging 105.0/ }))
      .toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Games in 2026" })).toBeInTheDocument();
    expect(document.querySelectorAll("[data-history-step]")).toHaveLength(0);
    expect(screen.queryByText(/Projected season average, 10–90% band/)).toBeNull();
  });

  test("without last season's games the season block keeps its empty state", () => {
    render(<FantasyBoardTable board={board([row(0), row(3)])} params={parseFantasyParams({ player: "p3" })}
                              detail={detail()} />);
    expect(screen.getByRole("heading", { level: 3, name: "Season so far" })).toBeInTheDocument();
    expect(screen.getByText("No games played yet this season.")).toBeInTheDocument();
  });

  test("a player whose details didn't load still gets a panel that says so", () => {
    render(<FantasyBoardTable board={board([row(0), row(3)])} params={parseFantasyParams({ player: "p3" })}
                              detail="error" />);
    expect(screen.getByText(/details aren.t available/)).toBeInTheDocument();
  });

  test("a player with no projection (404) says so for the season", () => {
    render(<FantasyBoardTable board={board([row(0), row(3)])} params={parseFantasyParams({ player: "p3" })}
                              detail="missing" />);
    expect(screen.getByText("No projection for this player in 2027.")).toBeInTheDocument();
  });

  test("an open player below the top 100 shows the whole board with his panel", () => {
    const list = Array.from({ length: 120 }, (_, i) => row(i, { expected_season_avg: 130 - i * 0.5 }));
    render(<FantasyBoardTable board={board(list)} params={parseFantasyParams({ player: "p110" })}
                              detail={detail({ player_id: "p110" })} />);
    expect(document.querySelector('[data-panel="p110"]')).not.toBeNull();
    expect(screen.getByRole("link", { name: "Show the top 100" })).toHaveAttribute("href", "/fantasy");
  });
});

describe("FantasyWorking", () => {
  test("each printed line reproduces (count × weight = subtotal); the total is the stored expected score", () => {
    render(<FantasyWorking estimate={estimate()} backtest={false} />);
    const lines = Array.from(document.querySelectorAll("[data-stat]"));
    expect(lines).toHaveLength(9);
    expect(lines[0].textContent).toMatch(/Kicks\s*18\.12\s*×\s*3\s*=\s*54\.36/);
    expect(lines[5].textContent).toMatch(/Frees against\s*1\.07\s*×\s*−3\s*=\s*−3\.21/);
    const num = (text: string) => Number(text.replace("−", "-").replace(/[^-\d.]/g, ""));
    let sum = 0;
    for (const line of lines) {
      const count = num(line.querySelector("[data-count]")!.textContent!);
      const weight = Number(line.querySelector("[data-weight]")!.getAttribute("data-weight"));
      const subtotal = num(line.querySelector("[data-subtotal]")!.textContent!);
      expect(subtotal).toBeCloseTo(count * weight, 6);
      sum += subtotal;
    }
    const total = document.querySelector("[data-total]")!;
    expect(total.textContent).toBe("109.6");
    expect(Math.abs(sum - 109.6)).toBeLessThan(0.05);
    expect(screen.getByText(/10–90% range 76 to 137/)).toBeInTheDocument();
  });

  test("the opponent as Western Bulldogs, the status and time on ground", () => {
    render(<FantasyWorking estimate={estimate()} backtest={false} />);
    expect(screen.getByText("WBD")).toBeInTheDocument();
    expect(screen.getByText(/Western Bulldogs/)).toBeInTheDocument();
    expect(screen.queryByText(/Footscray/)).toBeNull();
    expect(screen.getByText("Selected")).toBeInTheDocument();
    expect(screen.getByText(/Expected time on ground/)).toHaveTextContent("Expected time on ground 85%");
  });

  test("an unnamed team says so; no estimate is a graphite line", () => {
    const { unmount } = render(<FantasyWorking estimate={estimate({ status: "expected", expected_tog: null })}
                                               backtest={false} />);
    expect(screen.getByText(/team not named yet/)).toBeInTheDocument();
    unmount();
    const { unmount: gone } = render(<FantasyWorking estimate={null} backtest={false} />);
    expect(screen.getByText("No next-game projection yet")).toBeInTheDocument();
    gone();
    render(<FantasyWorking estimate={null} backtest />);
    expect(screen.getByText("Next-game projections aren't kept for past seasons")).toBeInTheDocument();
  });
});

describe("round strip", () => {
  test("a cell per remaining round, a bye as B, an injured next game outlined as Inj", () => {
    const d = detail({ rounds: [round(1, { chance_of_playing: 0 }), round(2, { bye: true, opponent: null,
      chance_of_playing: 0, expected_score: null }), round(3, { opponent: "Footscray", chance_of_playing: 0.92 })] });
    render(<FantasyRoundStrip cells={stripCells(d, -1, "injured", "live")} backtest={false} />);
    expect(screen.getByRole("img", { name: "Round 1 v Carlton: injured, not expected to play" }))
      .toHaveTextContent("Inj");
    expect(screen.getByRole("img", { name: "Round 2: bye" })).toHaveTextContent("B");
    const third = screen.getByRole("img", { name: "Round 3 v Western Bulldogs: expected 98, 92% chance" });
    expect(third).toHaveTextContent("WBD");
    expect(third).toHaveAttribute("data-step", "4");
  });

  test("rounds already played are left out; a zero chance is only Inj for an injured next game", () => {
    const d = detail({ rounds: [round(4), round(5, { chance_of_playing: 0 }), round(6, { chance_of_playing: 0 })] });
    const cells = stripCells(d, 4, null, "live");
    expect(cells.map((c) => [c.round, c.kind])).toEqual([[5, "projected"], [6, "projected"]]);
    expect(stripCells(d, 4, "injured", "live").map((c) => c.kind)).toEqual(["injured", "projected"]);
  });

  test("a bye first: Inj marks his next game, the first round that isn't a bye", () => {
    const d = detail({ rounds: [round(5, { bye: true, opponent: null, chance_of_playing: 0, expected_score: null }),
      round(6, { chance_of_playing: 0 }), round(7, { chance_of_playing: 0 })] });
    expect(stripCells(d, 4, "injured", "live").map((c) => c.kind)).toEqual(["bye", "injured", "projected"]);
  });

  test("a live season with no rounds left is empty, never what happened", () => {
    const d = detail({ rounds: [], games: [game(11, 120)] });
    expect(stripCells(d, 10, null, "live")).toEqual([]);
  });

  test("a backtest season fills the rest of the season with what happened", () => {
    const d = detail({ rounds: [], games: [game(9, 100), game(11, 120), game(12, null)] });
    const cells = stripCells(d, 10, null, "backtest");
    expect(cells.map((c) => [c.round, c.kind, c.score])).toEqual([[11, "played", 120], [12, "none", null]]);
  });
});

describe("history chart", () => {
  const d = detail({
    history: [history(-1, 100), history(0, 104), history(1, 106), history(3, 110)],
    games: [game(0, 120), game(1, 96), game(3, 130), game(4, null)],
    rounds: [],
  });

  test("an ink dot per scored game and a fluoro step per history row, named for screen readers", () => {
    render(<FantasyHistoryChart history={d.history} games={d.games} rounds={d.rounds} afterRound={null} />);
    expect(document.querySelectorAll("[data-dot]")).toHaveLength(3);
    expect(document.querySelectorAll("[data-history-step]")).toHaveLength(4);
    expect(screen.getByRole("img", { name: /^Projected season average by round/ })).toBeInTheDocument();
  });

  test("geometry: steps start after their round and meet the next, dots at their rounds", () => {
    const g = historyGeometry(d.history, d.games, d.rounds);
    expect([g.lo, g.hi]).toEqual([0, 4]);
    expect(g.steps.map((s) => [s.x0, s.x1])).toEqual([[-0.5, 0.5], [0.5, 1.5], [1.5, 3.5], [3.5, 4.5]]);
    expect(g.dots.map((p) => p.round)).toEqual([0, 1, 3]);
    expect(g.yMin).toBeLessThanOrEqual(85);
    expect(g.yMax).toBeGreaterThanOrEqual(130);
  });
});
