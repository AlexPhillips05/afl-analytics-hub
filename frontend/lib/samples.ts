// Real games from the database (2026 backtest and 2027 live tips, as of 2026-12-09), used by /style-guide and tests.
import type { Accuracy, Game } from "@/lib/api";

/** 2027 Round 1 opener, upcoming. */
export const UPCOMING: Game = {
  fixture_id: "CD_M20270140101",
  start_time: "2027-03-17T08:30:00Z",
  time_confirmed: true,
  venue: "S.C.G.",
  home_team: "Sydney",
  away_team: "Geelong",
  tip: "Sydney",
  home_win_prob: 0.6151,
  pred_home_margin: 9.11,
  locked: false,
  home_elo: 1638.8,
  away_elo: 1624.4,
  home_vai: 74.3,
  away_vai: 7.3,
  home_lineup: null,
  away_lineup: null,
  lineup_source: null,
  lineup_notes: [],
  result: null,
  market: null,
  weather: null,
};

/** An upcoming game with a lineup adjustment (illustrative: Collingwood without its best player). */
export const LINEUP: Game = {
  ...UPCOMING,
  fixture_id: "CD_M20270140199",
  home_team: "Collingwood",
  away_team: "Carlton",
  venue: "M.C.G.",
  home_lineup: -31,
  away_lineup: 2,
  lineup_source: "sheet",
  lineup_notes: [{ team: "Collingwood", player: "Nick Daicos", change: "out", elo: -27.4, since: null }],
};

/** The same game as it looks once it has started but before the result is loaded (state example). */
export const LOCKED: Game = { ...UPCOMING, locked: true };

/** 2027 Round 17: matchup known, date provisional (the AFL lists a placeholder Monday). */
export const PROVISIONAL: Game = {
  fixture_id: "CD_M20270141702",
  start_time: "2027-07-05T02:00:00Z",
  time_confirmed: false,
  venue: "M.C.G.",
  home_team: "Collingwood",
  away_team: "Brisbane Lions",
  tip: "Brisbane Lions",
  home_win_prob: 0.429,
  pred_home_margin: -7.25,
  locked: false,
  home_elo: 1530.3,
  away_elo: 1627.1,
  home_vai: 58.2,
  away_vai: 11.0,
  home_lineup: null,
  away_lineup: null,
  lineup_source: null,
  lineup_notes: [],
  result: null,
  market: null,
  weather: null,
};

/** 2026 Grand Final (backtest): tipped Brisbane 56%, Brisbane won by 7. */
export const CORRECT: Game = {
  fixture_id: "CD_M20260142901",
  start_time: "2026-09-26T04:30:00Z",
  time_confirmed: true,
  venue: "M.C.G.",
  home_team: "Fremantle",
  away_team: "Brisbane Lions",
  tip: "Brisbane Lions",
  home_win_prob: 0.4391,
  pred_home_margin: -5.38,
  locked: true,
  home_elo: 1637.6,
  away_elo: 1665.6,
  home_vai: -4.1,
  away_vai: 10.5,
  home_lineup: null,
  away_lineup: null,
  lineup_source: null,
  lineup_notes: [],
  result: { home_score: 89, away_score: 96, home_margin: -7, tip_correct: true, margin_error: 1.62, bits: 0.1658 },
  market: null,
  weather: null,
};

/** 2026 preliminary final (backtest): tipped Sydney 69%, Fremantle won by 12. */
export const WRONG: Game = {
  fixture_id: "CD_M20260142802",
  start_time: "2026-09-18T09:40:00Z",
  time_confirmed: true,
  venue: "S.C.G.",
  home_team: "Sydney",
  away_team: "Fremantle",
  tip: "Sydney",
  home_win_prob: 0.6922,
  pred_home_margin: 17.15,
  locked: true,
  home_elo: 1689.0,
  away_elo: 1621.6,
  home_vai: 74.5,
  away_vai: 1.0,
  home_lineup: null,
  away_lineup: null,
  lineup_source: null,
  lineup_notes: [],
  result: { home_score: 71, away_score: 83, home_margin: -12, tip_correct: false, margin_error: 29.15, bits: -0.6999 },
  market: null,
  weather: null,
};

/** 2026 Round 23 (backtest): Western Bulldogs 82 drew Carlton 82. */
export const DRAW: Game = {
  fixture_id: "CD_M20260142309",
  start_time: "2026-08-16T05:15:00Z",
  time_confirmed: true,
  venue: "Docklands",
  home_team: "Footscray",
  away_team: "Carlton",
  tip: "Carlton",
  home_win_prob: 0.4469,
  pred_home_margin: -5.61,
  locked: true,
  home_elo: 1471.5,
  away_elo: 1557.9,
  home_vai: 77.8,
  away_vai: 28.5,
  home_lineup: null,
  away_lineup: null,
  lineup_source: null,
  lineup_notes: [],
  result: { home_score: 82, away_score: 82, home_margin: 0, tip_correct: true, margin_error: 5.61, bits: -0.0082 },
  market: null,
  weather: null,
};

/** 2026 backtest season totals (GET /api/accuracy?source=backtest&season=2026), rounds omitted. */
export const BACKTEST_2026: Accuracy = {
  season: 2026,
  source: "backtest",
  games: 218,
  tips_correct: 157,
  tip_accuracy: 0.7202,
  bits_per_game: 0.2164,
  mae: 25.82,
  rounds: [],
  market: null,
};
