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
  fixture_id: id, start_time: "2027-03-17T08:30:00Z", home, away, venue: "S.C.G.", home_win_prob: 0.6, pred_home_margin: 9.4,
  home_score: null, away_score: null, weather: null, ...over,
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

  test("status tags: INT and Emergency; Expected only for the one club not yet named", () => {
    expect(statusTag("selected", false, false)).toBeNull();
    expect(statusTag("bench", false, false)).toBe("INT");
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

  test("a wet game carries the wet tag on its time line, and the key explains it; dry games carry none", () => {
    const wet = round(twoGames.games, [
      fixture("f1", "Sydney", "Geelong", { weather: { kind: "forecast", rain_mm: 12.4, wind_kmh: 30 } }),
      fixture("f2", "Fremantle", "Footscray", { start_time: "2027-03-18T09:10:00Z",
        weather: { kind: "forecast", rain_mm: 1.2, wind_kmh: 10 } }),
    ]);
    render(<FantasyRoundGames data={wet} params={params} season={2026} panelRound={9} source="backtest" />);
    const [first, second] = screen.getAllByRole("article");
    expect(within(first).getByTitle("Wet: 12mm of rain forecast at the ground on the day")).toHaveTextContent("Wet · 12mm forecast");
    expect(within(second).queryByText(/Wet/)).toBeNull();
    expect(screen.getByText(/^Wet: 5mm or more of rain/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Read about weather effects on fantasy" })).toHaveAttribute(
      "href", "/about/fantasy#wet-weather");
  });

  test("a wet-adjusted score is the one shown, ranked by it, with the model's own in its title", () => {
    const games = twoGames.games.map((g) => (g.name === "Errol Gulden" ? { ...g, wet_expected_score: 113.4 } : g));
    render(<FantasyRoundGames data={round(games, twoGames.fixtures)} params={params} season={2026} panelRound={9}
                              source="backtest" />);
    const [first] = screen.getAllByRole("article");
    const names = within(first).getAllByRole("link").map((a) => a.getAttribute("data-player-link"));
    expect(names).toEqual(["errol-gulden", "chad-warner", "max-holmes"]);   // Sydney: Gulden 113 (wet, model 104) > Warner 112
    expect(within(first).getByTitle("Wet-adjusted from the model's 104.00")).toHaveTextContent("113.40");
    expect(within(first).getAllByText("Proj")).toHaveLength(2);
  });

  test("no wet key when no game is wet", () => {
    render(<FantasyRoundGames data={twoGames} params={params} season={2026} panelRound={9} source="backtest" />);
    expect(screen.queryByText(/^Wet: 5mm or more of rain/)).toBeNull();
  });

  test("a block per fixture with its clubs' columns, sorted by expected score", () => {
    render(<FantasyRoundGames data={twoGames} params={params} season={2026} panelRound={9} source="backtest" />);
    const blocks = screen.getAllByRole("article");
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toHaveAccessibleName("Sydney Swans v Geelong Cats");
    const names = within(blocks[0]).getAllByRole("link").map((a) => a.getAttribute("data-player-link"));
    expect(names).toEqual(["chad-warner", "errol-gulden", "max-holmes"]);
  });

  test("status tags and AFL Fantasy positions (not the team sheet's); Footscray is the Western Bulldogs", () => {
    const positions = new Map([["chad-warner", ["MID"]], ["max-holmes", ["DEF", "MID"]]]);
    render(<FantasyRoundGames data={twoGames} params={params} season={2026} panelRound={9} source="backtest"
                              positions={positions} />);
    expect(screen.getByText("INT")).toBeInTheDocument();
    expect(screen.queryByText("Bench")).toBeNull();
    expect(screen.getByText("Emergency")).toBeInTheDocument();
    expect(screen.queryByText("Selected")).toBeNull();
    expect(screen.queryByText("C")).toBeNull();
    const warner = screen.getByText("Chad Warner").closest("li")!;
    expect(within(warner).getByText("MID")).toHaveClass("bg-pos-mid");
    const holmes = screen.getByText("Max Holmes").closest("li")!;
    expect(within(holmes).getAllByText(/^(DEF|MID)$/).map((t) => t.textContent)).toEqual(["DEF", "MID"]);
    expect(screen.getByRole("article", { name: "Fremantle v Western Bulldogs" })).toBeInTheDocument();
    expect(screen.getAllByText("WBD").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Footscray/)).toBeNull();
  });

  test("each game's tip sits beside its club fields: tipped club, chance and margin", () => {
    render(<FantasyRoundGames data={twoGames} params={params} season={2026} panelRound={9} source="backtest" />);
    const game = screen.getByRole("article", { name: "Sydney Swans v Geelong Cats" });
    expect(within(game).getByText("Tip: Sydney Swans, 60% chance.")).toBeInTheDocument();
    expect(within(game).getByText("By 9 pts")).toBeInTheDocument();
  });

  test("a played game: the result on the time line and the tip's outcome on its marker", () => {
    const data = round([est("f1", "Sydney", "A", 90), est("f2", "Fremantle", "B", 80), est("f3", "Adelaide", "C", 70)], [
      fixture("f1", "Sydney", "Geelong", { home_score: 92, away_score: 80 }),
      fixture("f2", "Fremantle", "Footscray", { home_score: 60, away_score: 95, start_time: "2027-03-18T09:10:00Z" }),
      fixture("f3", "Adelaide", "Carlton", { home_score: 70, away_score: 70, start_time: "2027-03-19T09:10:00Z" }),
    ]);
    render(<FantasyRoundGames data={data} params={params} season={2026} panelRound={9} source="backtest" />);
    const won = screen.getByRole("article", { name: "Sydney Swans v Geelong Cats" });
    expect(within(won).getByText("SYD won 92–80")).toBeInTheDocument();
    expect(within(won).getByText(/^Correct tip: Sydney Swans/)).toBeInTheDocument();
    expect(won.querySelector("[data-outcome]")).toHaveClass("bg-marker");
    const lost = screen.getByRole("article", { name: /^Fremantle v/ });
    expect(within(lost).getByText("WBD won 60–95")).toBeInTheDocument();
    expect(within(lost).getByText(/^Wrong tip: Fremantle/)).toBeInTheDocument();
    expect(lost.querySelector("[data-outcome]")).not.toHaveClass("bg-marker");
    const drawn = screen.getByRole("article", { name: /^Adelaide Crows v/ });
    expect(within(drawn).getByText("Drawn 70–70")).toBeInTheDocument();
    expect(within(drawn).getByText(/^Draw, counted as correct/)).toBeInTheDocument();
  });

  test("an unplayed game has no result and a plain tip", () => {
    render(<FantasyRoundGames data={twoGames} params={params} season={2027} panelRound={-1} source="live" />);
    expect(document.querySelectorAll("[data-result]")).toHaveLength(0);
    expect(document.querySelectorAll("[data-outcome='pending']")).toHaveLength(2);
  });

  test("an away tip and a game without a margin", () => {
    const data = round([est("f1", "Sydney", "A", 90)],
      [fixture("f1", "Sydney", "Geelong", { home_win_prob: 0.3, pred_home_margin: null })]);
    render(<FantasyRoundGames data={data} params={params} season={2026} panelRound={9} source="backtest" />);
    expect(screen.getByText("Tip: Geelong Cats, 70% chance.")).toBeInTheDocument();
    expect(screen.queryByText(/^By /)).toBeNull();
  });

  test("the not-named line replaces the status tags before team sheets", () => {
    const data = round(
      [est("f1", "Sydney", "A", 90, { status: "expected" }), est("f1", "Geelong", "B", 80, { status: "expected" })],
      [fixture("f1", "Sydney", "Geelong")],
    );
    render(<FantasyRoundGames data={data} params={params} season={2027} panelRound={-1} source="live" />);
    expect(screen.getByText("Teams not named yet: projecting each club's listed players most likely to play")).toBeInTheDocument();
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

  test("injuries: the injury cross on his row and the list's entry under his name in the panel", () => {
    const hurt = { injury: "Hamstring", estimated_return: "2-3 weeks", updated_date: "2026-05-20", kind: "weeks" } as const;
    const open = parseFantasyParams({ view: "round", game: "10", player: "errol-gulden" });
    const detail = { season: 2026, player_id: "errol-gulden", rounds: [], history: [], games: [], next_game: null,
      injury: hurt };
    render(<FantasyRoundGames data={twoGames} params={open} season={2026} panelRound={9} source="backtest"
                              detail={detail} injuries={new Map([["errol-gulden", hurt]])} />);
    const row = screen.getAllByRole("listitem").find((li) => li.getAttribute("data-player") === "Errol Gulden")!;
    expect(within(row).getByTitle("Hamstring · 2–3 weeks (injury list, 20 May)")).toHaveTextContent("Injured:");
    const panel = screen.getByRole("region", { name: /Errol Gulden/ });
    expect(panel.querySelector("[data-injury-line]")).toHaveTextContent("Hamstring · 2–3 weeks (injury list, 20 May)");
    expect(screen.getAllByTitle(/injury list/)).toHaveLength(1); // only Gulden is listed
    expect(screen.getByText(/hover for details/)).toBeInTheDocument(); // the key line above the games
  });

  test("empty state when the round has no estimates", () => {
    render(<FantasyRoundGames data={round([], [])} params={params} season={2027} panelRound={-1} source="live" />);
    expect(screen.getByText(/No next-game projections for Round 10/)).toBeInTheDocument();
  });
});
