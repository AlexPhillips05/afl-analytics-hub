import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { FantasyBoardTable } from "@/components/fantasy-board";
import { FantasyHistoryChart } from "@/components/fantasy-history-chart";
import { PanelPlaceholder } from "@/components/fantasy-panel-slot";
import { FantasyRoundStrip } from "@/components/fantasy-round-strip";
import { FantasyWorking } from "@/components/fantasy-working";
import type {
  FantasyBoard, FantasyEstimate, FantasyGameRow, FantasyHistoryRow, FantasyPlayerDetail, FantasyPlayerRow,
  FantasyRoundRow,
} from "@/lib/api";
import { historyGeometry, injuryText, parseFantasyParams, stripCells } from "@/lib/fantasy";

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
  test("by URL renders the panel under that player's row, its toggle (turned up) closing it", () => {
    const params = parseFantasyParams({ player: "p3", sort: "vorp" });
    render(<FantasyBoardTable board={board([0, 1, 2, 3, 4].map((i) => row(i)))} params={params} detail={detail()} />);
    const rows = screen.getAllByRole("row");
    const at = rows.findIndex((r) => r.getAttribute("data-player") === "Player 3");
    expect(rows[at + 1]).toHaveAttribute("data-panel", "p3");
    expect(document.querySelectorAll("[data-panel]")).toHaveLength(1);
    const link = within(rows[at]).getByRole("link", { name: /Player 3/ });
    expect(link).toHaveAttribute("aria-expanded", "true");
    expect(link).toHaveAccessibleName("Player 3: hide details");
    expect(link.querySelector("svg")).toHaveClass("rotate-180");
    expect(link).toHaveAttribute("href", "/fantasy?sort=vorp");
    // Other rows' toggles still open their own player, keeping the settings.
    expect(screen.getByRole("link", { name: /Player 1/ })).toHaveAttribute("href", "/fantasy?sort=vorp&player=p1");
  });

  test("the close control and Escape drop player from the URL and return focus to the row's toggle", async () => {
    const params = parseFantasyParams({ player: "p3", sort: "vorp" });
    render(<FantasyBoardTable board={board([0, 1, 2, 3].map((i) => row(i)))} params={params} detail={detail()} />);
    expect(screen.getByRole("link", { name: /Close/ })).toHaveAttribute("href", "/fantasy?sort=vorp");
    fireEvent.keyDown(document, { key: "Escape" });
    // Focus goes back at once and the toggle turns; the URL changes once the panel has collapsed.
    expect(screen.getByRole("link", { name: /Player 3/ })).toHaveFocus();
    expect(screen.getByRole("link", { name: "Player 3: show details" })).toHaveAttribute("aria-expanded", "false");
    expect(push).not.toHaveBeenCalled();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/fantasy?sort=vorp", { scroll: false }));
  });

  test("before his first game, the season block is this season's: its rounds ahead, the projection, no scores", () => {
    render(<FantasyBoardTable board={board([row(0), row(3)])} params={parseFantasyParams({ player: "p3" })}
                              detail={detail({ games: [], rounds: [round(1), round(2), round(3)] })} />);
    expect(screen.getByRole("heading", { level: 3, name: "Season so far" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 3, name: /^\d{4} season$/ })).toBeNull();
    expect(screen.getByRole("img", { name: /^Projected season average by round.*no games played yet/ }))
      .toBeInTheDocument();
    expect(document.querySelectorAll("[data-history-step]")).toHaveLength(1);       // the pre-season projection
    expect(document.querySelectorAll("[data-dot]")).toHaveLength(0);
    expect(screen.getByText("No games played yet this season.")).toBeInTheDocument();
  });

  test("with no rounds known either, the season block keeps its empty state", () => {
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
    expect(screen.getByText(/10–90% Outcome Range 76 to 137/)).toBeInTheDocument();
  });

  test("the opponent as Western Bulldogs, the status and time on ground", () => {
    render(<FantasyWorking estimate={estimate()} backtest={false} />);
    expect(screen.getByText("WBD")).toBeInTheDocument();
    expect(screen.getByText(/Western Bulldogs/)).toBeInTheDocument();
    expect(screen.queryByText(/Footscray/)).toBeNull();
    expect(screen.getByText("Selected")).toBeInTheDocument();
    expect(screen.getByText(/Expected time on ground/)).toHaveTextContent("Expected time on ground 85%");
  });

  test("the opponent follows \"vs\" at home and \"@\" away", () => {
    const { unmount } = render(<FantasyWorking estimate={estimate({ opponent: "Carlton", home: true })}
                                               backtest={false} />);
    expect(screen.getByText("vs")).toBeInTheDocument();
    unmount();
    render(<FantasyWorking estimate={estimate({ opponent: "Carlton", home: false })} backtest={false} />);
    expect(screen.getByText("@")).toBeInTheDocument();
    expect(screen.queryByText("vs")).toBeNull();
  });

  test("a backtest game adds what he scored, in ink beside the fluoro expected score", () => {
    render(<FantasyWorking estimate={estimate({ round: 5, actual_score: 131 })} backtest />);
    expect(screen.getByText("Actual score").nextElementSibling).toHaveTextContent("131");
    expect(document.querySelector("[data-actual] dd")).not.toHaveClass("bg-marker");
  });

  test("an unnamed team says so; no estimate is a graphite line", () => {
    const { unmount } = render(<FantasyWorking estimate={estimate({ status: "expected", expected_tog: null })}
                                               backtest={false} />);
    expect(screen.getByText("Final team not out yet: projected as if he plays")).toBeInTheDocument();
    unmount();
    const { unmount: gone } = render(<FantasyWorking estimate={null} backtest={false} />);
    expect(screen.getByText("No next-game projection yet")).toBeInTheDocument();
    gone();
    render(<FantasyWorking estimate={null} backtest />);
    expect(screen.getByText("No more games after this round")).toBeInTheDocument();
  });
});

const HURT = { injury: "Hamstring", estimated_return: "2-3 weeks", updated_date: "2027-03-18", kind: "weeks" } as const;

describe("round strip", () => {
  test("a cell per remaining round, a bye as B, an injured next game outlined with the injury cross", () => {
    const d = detail({ rounds: [round(1, { chance_of_playing: 0, home: true }), round(2, { bye: true, opponent: null,
      chance_of_playing: 0, expected_score: null }),
      round(3, { opponent: "Footscray", chance_of_playing: 0.92, home: false })] });
    render(<FantasyRoundStrip cells={stripCells(d, -1, HURT, "live")} backtest={false} />);
    // "vs" at home, "@" away (read as "at").
    const first = screen.getByRole("img", { name: "Round 1 vs Carlton: injured, not expected to play" });
    expect(first.querySelector("svg path")).not.toBeNull();
    expect(first).toHaveTextContent("vs CAR");
    expect(screen.getByRole("img", { name: "Round 2: bye" })).toHaveTextContent("B");
    const third = screen.getByRole("img", { name: "Round 3 at Western Bulldogs: expected 98, 92% chance" });
    expect(third).toHaveTextContent("@ WBD");
    expect(third).toHaveAttribute("data-step", "4");
  });

  test("backtest cells carry home or away from his games", () => {
    const d = detail({ games: [{ round: 5, date: "2026-04-10", fantasy_points: 90, time_on_ground: 80,
      opponent: "Carlton", home: false }] });
    const cells = stripCells(d, 4, null, "backtest");
    expect(cells[0]).toMatchObject({ kind: "played", home: false, opponent: "Carlton" });
  });

  test("rounds already played are left out; under 5% is Inj only while he is on the injury list", () => {
    const d = detail({ rounds: [round(4), round(5, { chance_of_playing: 0 }), round(6, { chance_of_playing: 0.03 }),
      round(7, { chance_of_playing: 0.4 })] });
    const cells = stripCells(d, 4, null, "live");
    expect(cells.map((c) => [c.round, c.kind])).toEqual([[5, "projected"], [6, "projected"], [7, "projected"]]);
    // Every round the list rules him out of, not just the next.
    expect(stripCells(d, 4, HURT, "live").map((c) => c.kind)).toEqual(["injured", "injured", "projected"]);
  });

  test("a bye in the middle stays a bye", () => {
    const d = detail({ rounds: [round(5, { bye: true, opponent: null, chance_of_playing: 0, expected_score: null }),
      round(6, { chance_of_playing: 0 }), round(7, { chance_of_playing: 0.9 })] });
    expect(stripCells(d, 4, HURT, "live").map((c) => c.kind)).toEqual(["bye", "injured", "projected"]);
  });

  test("injury text: the entry on one line, its range with an en dash", () => {
    expect(injuryText(HURT)).toBe("Hamstring · 2–3 weeks (injury list, 18 Mar)");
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

  test("his scores are joined by one ink line through every scored round, in order", () => {
    render(<FantasyHistoryChart history={d.history} games={[game(3, 130), game(0, 120), game(1, 96)]}
                                rounds={d.rounds} afterRound={null} />);
    const line = document.querySelector("[data-score-line]")!;
    expect(line).toHaveAttribute("stroke", "var(--ink)");
    expect(line.getAttribute("d")!.match(/[ML]/g)).toEqual(["M", "L", "L"]);
    const xs = line.getAttribute("d")!.split(/[ML]/).filter(Boolean).map((p) => Number(p.trim().split(" ")[0]));
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);                       // left to right: round order
  });

  test("one game: a dot, no line", () => {
    render(<FantasyHistoryChart history={d.history} games={[game(1, 96)]} rounds={d.rounds} afterRound={null} />);
    expect(document.querySelectorAll("[data-dot]")).toHaveLength(1);
    expect(document.querySelector("[data-score-line]")).toBeNull();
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

describe("the panel opens at once, before his details arrive", () => {
  test("a plain click is handled in place: it navigates without the browser following the link", () => {
    render(<FantasyBoardTable board={board([0, 1, 2].map((i) => row(i)))} params={parseFantasyParams({})} />);
    const toggle = screen.getByRole("link", { name: "Player 1: show details" });
    const followed = fireEvent.click(toggle);
    expect(followed).toBe(false);                                    // default prevented: the board navigates itself
    expect(push).toHaveBeenCalledWith("/fantasy?player=p1", { scroll: false });
  });

  test("the placeholder names the player and says it's loading", () => {
    render(<PanelPlaceholder name="Player 1" />);
    expect(screen.getByRole("status")).toHaveTextContent(/Player 1.*loading/);
  });

  test("the placeholder is built like the panel it stands in for, so it opens to the same size", () => {
    const shape = { season: 2025, round: 12, backtest: true, gamesSoFar: 11, gamesLeft: 9.4, roundsLeft: 12 };
    const { container, unmount } = render(<PanelPlaceholder name="Player 1" shape={shape} />);
    const grids = container.querySelectorAll(".grid-cols-\\[repeat\\(auto-fill\\,minmax\\(2\\.75rem\\,1fr\\)\\)\\]");
    expect([...grids].map((g) => g.children.length)).toEqual([12, 20]);     // round strip; the season's games
    expect(container).toHaveTextContent("After Round 12, as it happened");    // block titles as ghost text
    // A backtest's next game is his first game after the round: the working's ghost, as live.
    expect(container).not.toHaveTextContent("No more games after this round");
    unmount();
    // Live before his first game: this season's rounds ahead and no games yet (as the loaded panel).
    const live = { season: 2027, round: -1, backtest: false, gamesSoFar: 0, gamesLeft: 20, roundsLeft: 24 };
    const { container: c2 } = render(<PanelPlaceholder name="Player 1" shape={live} />);
    const liveGrids = c2.querySelectorAll(".grid-cols-\\[repeat\\(auto-fill\\,minmax\\(2\\.75rem\\,1fr\\)\\)\\]");
    expect([...liveGrids].map((g) => g.children.length)).toEqual([24]);
    expect(c2).toHaveTextContent("Season so far");
    expect(c2).toHaveTextContent("No games played yet this season.");
  });

  test("a modified click is left to the browser (a new tab), not opened in place", () => {
    render(<FantasyBoardTable board={board([row(0)])} params={parseFantasyParams({})} />);
    fireEvent.click(screen.getByRole("link", { name: "Player 0: show details" }), { metaKey: true });
    expect(push).not.toHaveBeenCalled();
    expect(document.querySelectorAll("tr[data-panel]")).toHaveLength(0);
  });
});
