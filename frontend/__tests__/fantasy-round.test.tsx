import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { FantasyRoundGames } from "@/components/fantasy-round-games";
import type { FantasyEstimate, FantasyFixture, FantasyRound } from "@/lib/api";
import {
  fantasyHref, gameRoundCandidates, groupRound, parseFantasyParams, roundGrid, roundScale, statusTag,
} from "@/lib/fantasy";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
beforeEach(() => push.mockClear());

const fixture = (id: string, home: string, away: string, over: Partial<FantasyFixture> = {}): FantasyFixture => ({
  fixture_id: id, start_time: "2027-03-17T08:30:00Z", home, away, venue: "S.C.G.", home_win_prob: 0.6, ...over,
});

const est = (fixture_id: string, team: string, name: string, score: number,
  over: Partial<FantasyEstimate> = {}): FantasyEstimate => ({
  fixture_id, player_id: name.toLowerCase().replace(/ /g, "-"), name, status: "selected", position: "C",
  expected_tog: 80, expected_score: score, p10: score - 25, p50: score, p90: score + 28, stats: {}, team,
  start_time: null, opponent: null, ...over,
});

const round = (games: FantasyEstimate[], fixtures: FantasyFixture[]): FantasyRound => ({
  season: 2026, round: 10, fixtures, games,
});

const twoGames = round(
  [
    est("f2", "Fremantle", "Caleb Serong", 101),
    est("f1", "Geelong", "Max Holmes", 95),
    est("f1", "Sydney", "Errol Gulden", 104),
    est("f1", "Sydney", "Chad Warner", 112, { status: "bench", position: "INT" }),
    est("f2", "Footscray", "Marcus Bontempelli", 108, { status: "emergency" }),
  ],
  [fixture("f1", "Sydney", "Geelong"), fixture("f2", "Fremantle", "Footscray", { start_time: "2027-03-18T09:10:00Z" })],
);

describe("lib: round view helpers", () => {
  test("the game round lives in the URL only in the round view", () => {
    const params = parseFantasyParams({ view: "round", game: "10", round: "9" });
    expect(params.game).toBe(10);
    // Once the game round is set, the projection round (which only picks the default) drops out.
    expect(fantasyHref(params)).toBe("/fantasy?view=round&game=10");
    expect(fantasyHref(params, { view: "rankings" })).toBe("/fantasy?round=9");
    expect(fantasyHref(parseFantasyParams({ view: "round", round: "9" }))).toBe("/fantasy?round=9&view=round");
    expect(parseFantasyParams({ game: "x" }).game).toBeUndefined();
  });

  test("candidates: rounds after the board's round in order, then earlier ones latest first", () => {
    expect(gameRoundCandidates([0, 1, 2, 3, 4], 1)).toEqual([2, 3, 4, 1, 0]);
    expect(gameRoundCandidates([1, 2, 3], -1)).toEqual([1, 2, 3]);
    expect(gameRoundCandidates([0, 1, 2], 23)).toEqual([2, 1, 0]);
  });

  test("groups estimates by fixture and club, highest expected score first", () => {
    const groups = groupRound(twoGames);
    expect(groups.map((g) => g.fixture.fixture_id)).toEqual(["f1", "f2"]);
    expect(groups[0].home.map((e) => e.name)).toEqual(["Chad Warner", "Errol Gulden"]);
    expect(groups[0].away.map((e) => e.name)).toEqual(["Max Holmes"]);
    expect(groups[1].away.map((e) => e.name)).toEqual(["Marcus Bontempelli"]);
    expect(groups[0].notNamed).toBe(false);
  });

  test("status tags: Bench and Emergency; Expected only for the one club not yet named", () => {
    expect(statusTag("selected", false, false)).toBeNull();
    expect(statusTag("bench", false, false)).toBe("Bench");
    expect(statusTag("emergency", false, false)).toBe("Emergency");
    expect(statusTag("expected", true, false)).toBe("Expected");
    expect(statusTag("expected", true, true)).toBeNull();
    expect(statusTag("expected", false, false)).toBeNull();
  });

  test("a fixture is 'not named' when every estimate is expected", () => {
    const g = groupRound(round(
      [est("f1", "Sydney", "A", 90, { status: "expected" }), est("f1", "Geelong", "B", 80, { status: "expected" })],
      [fixture("f1", "Sydney", "Geelong")],
    ));
    expect(g[0].notNamed).toBe(true);
  });

  test("grid rows: stacked on phones, paired side by side, the panel after the open row", () => {
    // 2 home, 1 away, nothing open.
    expect(roundGrid(2, 1, null)).toEqual({
      home: [{ narrow: 2, wide: 2 }, { narrow: 3, wide: 3 }], away: [{ narrow: 5, wide: 2 }],
      heads: { home: { narrow: 1, wide: 1 }, away: { narrow: 4, wide: 1 } }, panel: null,
    });
    // The first home row open: the panel takes the next row in both layouts and the rest move down.
    expect(roundGrid(2, 1, { side: "home", index: 0 })).toEqual({
      home: [{ narrow: 2, wide: 2 }, { narrow: 4, wide: 4 }], away: [{ narrow: 6, wide: 2 }],
      heads: { home: { narrow: 1, wide: 1 }, away: { narrow: 5, wide: 1 } }, panel: { narrow: 3, wide: 3 },
    });
  });

  test("one range scale for the round, 0 to the largest 90th rounded up to tens", () => {
    expect(roundScale(twoGames.games)).toEqual({ min: 0, max: 140 });
  });
});

describe("FantasyRoundGames", () => {
  const params = parseFantasyParams({ view: "round", game: "10" });

  test("a block per fixture with its clubs' columns, sorted by expected score", () => {
    render(<FantasyRoundGames data={twoGames} params={params} season={2026} panelRound={9} source="backtest" />);
    const blocks = screen.getAllByRole("article");
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toHaveAccessibleName("Sydney Swans v Geelong Cats");
    const names = within(blocks[0]).getAllByRole("link").map((a) => a.getAttribute("data-player-link"));
    expect(names).toEqual(["chad-warner", "errol-gulden", "max-holmes"]);
  });

  test("status and position tags; Footscray is the Western Bulldogs", () => {
    render(<FantasyRoundGames data={twoGames} params={params} season={2026} panelRound={9} source="backtest" />);
    expect(screen.getByText("Bench")).toBeInTheDocument();
    expect(screen.getByText("Emergency")).toBeInTheDocument();
    expect(screen.queryByText("Selected")).toBeNull();
    expect(screen.getByText("INT")).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Fremantle v Western Bulldogs" })).toBeInTheDocument();
    expect(screen.getAllByText("WBD").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Footscray/)).toBeNull();
  });

  test("the not-named line replaces the status tags before team sheets", () => {
    const data = round(
      [est("f1", "Sydney", "A", 90, { status: "expected" }), est("f1", "Geelong", "B", 80, { status: "expected" })],
      [fixture("f1", "Sydney", "Geelong")],
    );
    render(<FantasyRoundGames data={data} params={params} season={2027} panelRound={-1} source="live" />);
    expect(screen.getByText("Teams not named yet: projecting each club's recent players")).toBeInTheDocument();
    expect(screen.queryByText("Expected")).toBeNull();
  });

  test("one club named, the other not: Expected tags on the unnamed club only, no game line", () => {
    const data = round(
      [est("f1", "Sydney", "A", 90), est("f1", "Geelong", "B", 80, { status: "expected" })],
      [fixture("f1", "Sydney", "Geelong")],
    );
    render(<FantasyRoundGames data={data} params={params} season={2027} panelRound={-1} source="live" />);
    expect(screen.queryByText(/Teams not named yet/)).toBeNull();
    const geelong = screen.getByRole("list", { name: "Geelong Cats players" });
    expect(within(geelong).getByText("Expected")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Sydney Swans players" })).queryByText("Expected")).toBeNull();
  });

  test("a fixture with no tip names its clubs instead of drawing fields", () => {
    const data = round([est("f1", "Sydney", "A", 90)], [fixture("f1", "Sydney", "Footscray", { home_win_prob: null })]);
    render(<FantasyRoundGames data={data} params={params} season={2026} panelRound={9} source="backtest" />);
    expect(screen.queryByRole("img", { name: /Sydney Swans \d+%/ })).toBeNull();
    const article = screen.getByRole("article", { name: "Sydney Swans v Western Bulldogs" });
    expect(within(article).getAllByText("Western Bulldogs").length).toBe(2); // the clubs line and the column head
  });

  test("a name links to the player's panel and keeps the round view", () => {
    render(<FantasyRoundGames data={twoGames} params={params} season={2026} panelRound={9} source="backtest" />);
    const link = screen.getByRole("link", { name: /Chad Warner/ });
    expect(link).toHaveAttribute("href", "/fantasy?view=round&game=10&player=chad-warner");
    expect(link).toHaveAttribute("aria-expanded", "false");
  });

  test("the open player's panel follows his row", () => {
    const open = parseFantasyParams({ view: "round", game: "10", player: "errol-gulden" });
    render(<FantasyRoundGames data={twoGames} params={open} season={2026} panelRound={9} source="backtest"
                              detail="missing" />);
    const panel = screen.getByRole("region", { name: /Errol Gulden, Sydney Swans/ });
    expect(panel).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Errol Gulden/ })).toHaveAttribute("aria-expanded", "true");
    // His row is marked open by its tint alone (no side bar, no shadow).
    const row = screen.getAllByRole("listitem").find((li) => li.getAttribute("aria-current") === "true")!;
    expect(row).toHaveAttribute("data-player", "Errol Gulden");
    expect(row.querySelector("[data-open-bar]")).toBeNull();
    expect(row.querySelector('[class*="color-mix"]')).not.toBeNull();
  });

  test("a backtest player's panel from this view works through this round's estimate", () => {
    const open = parseFantasyParams({ view: "round", game: "10", player: "errol-gulden" });
    const stats = { kicks: 10, handballs: 12 };
    const data = round([est("f1", "Sydney", "Errol Gulden", 104, { stats })], [fixture("f1", "Sydney", "Geelong")]);
    const detail = { season: 2026, player_id: "errol-gulden", rounds: [], history: [], games: [], next_game: null };
    render(<FantasyRoundGames data={data} params={open} season={2026} panelRound={9} source="backtest"
                              detail={detail} />);
    const panel = screen.getByRole("region", { name: /Errol Gulden/ });
    expect(within(panel).getByRole("heading", { name: "Round 10" })).toBeInTheDocument();
    expect(within(panel).queryByText(/aren't kept for past seasons/)).toBeNull();
    expect(panel.querySelector("[data-total]")).toHaveTextContent("104.0");
    expect(within(panel).getByText("Geelong Cats")).toBeInTheDocument(); // the opponent, from the fixture
  });

  test("empty state when the round has no estimates", () => {
    render(<FantasyRoundGames data={round([], [])} params={params} season={2027} panelRound={-1} source="live" />);
    expect(screen.getByText(/No next-game projections for Round 10/)).toBeInTheDocument();
  });
});
