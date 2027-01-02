// Typed client for the read-only FastAPI backend (backend/app/schemas.py). Server-side only: API_URL is not
// exposed to the browser.

export type Source = "live" | "backtest";

export type Result = {
  home_score: number;
  away_score: number;
  home_margin: number;
  tip_correct: boolean;
  margin_error: number;
  bits: number;
};

export type Highlight = "game_of_round" | "upset_watch";

export type Game = {
  fixture_id: string;
  start_time: string; // ISO 8601, UTC
  time_confirmed: boolean; // false while the AFL lists a provisional date
  venue: string | null; // AFL Tables name; null while to be confirmed
  home_team: string; // AFL Tables names (see lib/teams.ts)
  away_team: string;
  tip: string;
  home_win_prob: number;
  pred_home_margin: number;
  pred_total: number | null; // predicted points, both sides (null: none stored)
  margin_spread: number | null; // 10-90% margin range: points either side of pred_home_margin
  rain_points: number | null; // points already taken off pred_total for rain (null: none)
  locked: boolean;
  // The working behind the tip: pre-game Elo ratings and Venue Adjustment Index values (see lib/working.ts).
  home_elo: number;
  away_elo: number;
  home_vai: number;
  away_vai: number;
  // Lineup adjustment in Elo points (strength = elo + vai + lineup); null when the tip has none.
  home_lineup: number | null;
  away_lineup: number | null;
  lineup_source: "sheet" | "expected" | "none" | null;
  lineup_notes: LineupNote[];
  result: Result | null;
  market: MarketTip | null; // the betting market's tip (display only); null when it has none for the game
  highlights?: Highlight[]; // marks on the tips page (backend/app/highlights.py)
  weather: FixtureWeather | null; // rain and wind at the ground on the day (the wet tag); null for a roof or no data
};

/** The betting market's tip: Squiggle's "Punters", a consensus of bookmakers' head-to-head odds. */
export type MarketTip = {
  tip: string; // AFL Tables name
  home_win_prob: number;
  pred_home_margin: number | null;
  tip_correct: boolean | null; // null until played (a draw counts as correct)
  margin_error: number | null;
  bits: number | null;
};

export type LineupNote = { team: string; player: string; change: "out" | "left" | "back" | "new" | "out_since" | "in"; elo: number | null; since?: string | null };

export type RoundTips = { season: number; round_number: number; round_name: string; source: Source; games: Game[] };

export type Metrics = {
  games: number;
  tips_correct: number;
  tip_accuracy: number | null;
  bits_per_game: number | null;
  mae: number | null;
};

/** The games where our tip and the bookmakers' differ: who was right (a draw is neither's). */
export type Disagreed = { games: number; ours: number; market: number; draws: number };

export type Accuracy = Metrics & {
  season: number;
  source: Source;
  rounds: (Metrics & { round_number: number; round_name: string; market: Metrics | null; disagreed?: Disagreed | null })[];
  disagreed?: Disagreed | null; // null without market tips
  market: Metrics | null; // the market's record on the same scored games (those it tipped); null if none
};

export type SeasonInfo = { season: number; sources: Source[] };
export type RoundInfo = { round_number: number; round_name: string };

export type LadderProjection = {
  expected_wins: number;
  expected_points: number;
  expected_percentage: number;
  finals: number; // share of simulated seasons inside the finals spots
  top4: number;
  first: number;
  positions: number[]; // share finishing in each place, 1st first
  premier?: number | null; // share winning the flag; null when none is stored
};

export type LadderTeam = {
  rank: number;
  team: string; // AFL Tables name (see lib/teams.ts)
  played: number;
  wins: number;
  losses: number;
  draws: number;
  points_for: number;
  points_against: number;
  percentage: number;
  points: number;
  rating: number | null; // Elo (lib/ratings.ts shows it as points vs average); null if not rated this season
  projection: LadderProjection | null;
  finished: number | null; // final place, once the season is over (replays of past seasons)
  rank_change: number | null; // places moved since the previous round (+ up); null until two rounds are played
};

export type ChanceKey = "finals" | "top4" | "last8" | "last6" | "prelim" | "grand_final" | "premier";

/** Each club's chances of every finals stage after each round of a season (one point per slot). */
export type LadderChances = {
  season: number;
  source: Source;
  finals_spots: number;
  simulations: number;
  generated_at: string;
  slots: { round: number; label: string; name: string }[];
  teams: { team: string; points: ({ round: number } & Record<ChanceKey, number>)[] }[];
};

export type Ladder = {
  season: number;
  finals_spots: number;
  as_of: string | null;
  latest_round: string | null;
  status: "pre-season" | "in-progress" | "final";
  projection_run: { simulations: number; generated_at: string } | null;
  points_per_elo: number | null; // points of predicted margin per Elo point
  after_round: number | null; // -1 pre-season, 0 Opening Round, 1-24; null when unknown
  source: "live" | "backtest" | null;
  final_round?: number | null; // a complete season's last home-and-away round (its button opens the final ladder)
  teams: LadderTeam[];
};

export type RatingGame = { opponent: string; venue: string; score_for: number; score_against: number; date: string };
export type RatingPoint = {
  slot: string; // a RatingSlot key
  rating: number; // Elo after the slot's game (before the first game for "start")
  change: number; // Elo change in this slot (0 for the start and byes)
  bye: boolean;
  game: RatingGame | null;
};
export type RatingSlot = { key: string; label: string }; // "start" | "R0".."R24" | "WF" | "F1" | "SF" | "PF" | "GF"
export type RatingTeam = { team: string; rating: number; points: RatingPoint[] };
export type RatingHistory = {
  season: number;
  as_of: string | null; // date of the last game included, "YYYY-MM-DD"; null before the first game
  points_per_elo: number | null; // null until the pipeline stores it: show Elo only
  slots: RatingSlot[];
  teams: RatingTeam[]; // highest latest rating first
};

/** status 0 = the API couldn't be reached. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const API_URL = process.env.API_URL ?? "http://localhost:8000";

type Params = Record<string, string | number | undefined>;

async function get<T>(path: string, params: Params = {}): Promise<T> {
  const url = new URL(path, API_URL);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  let response: Response;
  try {
    // Next.js 16: fetch is uncached by default, so data is fresh per request. API_KEY (server-side only; set on
    // Vercel) is the API's access key: backend/app/security.py.
    const key = process.env.API_KEY;
    response = await fetch(url, key ? { headers: { "X-API-Key": key } } : {});
  } catch {
    throw new ApiError(0, `Could not reach the API at ${API_URL}`);
  }
  if (!response.ok) throw new ApiError(response.status, `${url.pathname} returned ${response.status}`);
  return (await response.json()) as T;
}

export const getSeasons = () => get<SeasonInfo[]>("/api/seasons");
export const getRounds = (p: { season?: number; source?: Source }) => get<RoundInfo[]>("/api/rounds", p);
export const getTips = (p: { season?: number; round?: number; source?: Source }) => get<RoundTips>("/api/tips", p);
export const getAccuracy = (p: { season?: number; source?: Source }) => get<Accuracy>("/api/accuracy", p);
export const getLadderSeasons = () => get<number[]>("/api/ladder/seasons");
export const getLadder = (p: { season?: number; round?: number }) => get<Ladder>("/api/ladder", p);
export const getLadderRounds = (season: number) => get<number[]>("/api/ladder/rounds", { season });
export const getChancesSeasons = () => get<number[]>("/api/ladder/chances/seasons");
export const getChances = (p: { season?: number }) => get<LadderChances>("/api/ladder/chances", p);
export const getRatingSeasons = () => get<number[]>("/api/ratings/seasons");
export const getRatingHistory = (p: { season?: number }) => get<RatingHistory>("/api/ratings/history", p);

export type BrownlowSeason = { season: number; source: Source; rounds: number[] };

export type BrownlowPlayer = {
  player_id: string;
  name: string;
  team: string; // AFL Tables name
  votes_so_far: number;
  expected_total: number;
  low: number; // 10th percentile of the simulated total
  high: number; // 90th percentile
  p_win: number | null; // null when ineligible
  p_top3: number;
  ineligible: boolean;
  actual_votes: number | null; // once the season is counted
};

export type BrownlowBoard = {
  season: number;
  round: number;
  source: Source;
  simulations: number;
  generated_at: string; // ISO 8601, UTC
  players: BrownlowPlayer[];
};

export type SheetCellStatus = "played" | "dnp" | "bye" | "awaiting" | "projected";
export type SheetCell = {
  round: number;
  status: SheetCellStatus;
  expected_votes: number | null;
  actual_votes: number | null;
  fixture_id: string | null;
};
export type SheetPlayer = BrownlowPlayer & {
  win_trend: { round: number; p_win: number | null }[];
  cells: SheetCell[]; // one per entry of the sheet's rounds
};
export type BrownlowSheet = {
  season: number;
  round: number;
  source: Source;
  simulations: number;
  generated_at: string;
  counted: boolean;
  winners: string[]; // player ids of the counted season's Medal winner(s); empty until counted
  rounds: number[]; // every home-and-away round of the season, ascending
  players: SheetPlayer[];
};

export type GamePlayerVotes = {
  player_id: string;
  name: string;
  team: string;
  p3: number;
  p2: number;
  p1: number;
  expected_votes: number;
  actual_votes: number | null;
  outside_top: boolean; // polled votes (or the picked player) but not in the game's top players by expected votes
};
export type BrownlowGame = {
  fixture_id: string;
  start_time: string; // ISO 8601, UTC
  home_team: string;
  away_team: string;
  home_score: number | null;
  away_score: number | null;
  home_win_prob: number | null; // the stored tip's home win chance; null if the game has no tip
  players: GamePlayerVotes[]; // empty until the game has estimates
};
export type BrownlowGames = { season: number; round: number; source: Source; counted: boolean; games: BrownlowGame[] };

export const getBrownlowSeasons = () => get<BrownlowSeason[]>("/api/brownlow/seasons");
export const getBrownlowSheet = (p: { season?: number; round?: number; limit?: number }) =>
  get<BrownlowSheet>("/api/brownlow/sheet", p);
export const getBrownlowGames = (p: { season?: number; round?: number; player?: string }) =>
  get<BrownlowGames>("/api/brownlow/games", p);

export type FantasySeason = { season: number; source: Source; rounds: number[] };

export type FantasySettings = {
  league_size: number;
  def: number;
  mid: number;
  ruc: number;
  fwd: number;
  flex?: number;
  bench: number;
  sort: string;
  basis?: string; // "round" | "game"
};

export type FantasyPlayerRow = {
  player_id: string;
  name: string;
  team: string; // AFL Tables name (see lib/teams.ts)
  positions: string[];
  position_fallback: boolean; // true when the positions are ours, not AFL Fantasy's
  games_so_far: number;
  avg_so_far: number | null;
  expected_games_remaining: number;
  expected_rest_avg: number | null;
  expected_season_avg: number | null;
  expected_season_total: number;
  season_avg_p10: number | null;
  season_avg_p90: number | null;
  season_total_p10: number;
  season_total_p90: number;
  chance_next: number | null;
  af_proj_avg: number | null; // AFL Fantasy's projected average
  af_status: string | null;
  last_season_avg?: number | null; // home-and-away average last season (any club); null with no games
  last_season_games?: number;
  p_avg_100?: number | null; // chance of a 100+ season average if he plays 10+ games
  injury?: InjuryNote | null; // on the AFL.com.au injury list in force for this board
  market_rank?: number; // place in the mock draft's blended market order, 1 = first
  adp?: Partial<Record<"afl" | "keeper" | "slyder", number | null>>; // per platform (lib/adp.ts); null until a source exists
  ppr: number;
  vorp: number;
  vorp_position: string | null;
  rank: number;
};

export type FantasyBoard = {
  season: number;
  round: number;
  source: Source;
  remaining_rounds: number;
  settings: FantasySettings;
  players: FantasyPlayerRow[];
};

export type FantasyRoundRow = {
  round: number;
  bye: boolean;
  fixture_id: string | null;
  opponent: string | null; // AFL Tables name
  chance_of_playing: number;
  expected_score: number | null;
  score_sd: number | null;
  home?: boolean | null; // his club at home; null for a bye
};

export type FantasyHistoryRow = {
  after_round: number;
  expected_season_avg: number | null;
  season_avg_p10: number | null;
  season_avg_p90: number | null;
  expected_games_remaining: number;
};

export type FantasyGameRow = {
  round: number;
  date: string; // "YYYY-MM-DD"
  fantasy_points: number | null;
  time_on_ground: number | null;
  opponent: string | null;
  home?: boolean | null; // his club at home
};

/** What a player scored before a game, latest first (home-and-away games since 2012). */
export type FantasyForm = {
  last: number[]; // his last 5
  opponent: [season: number, score: number][]; // his last 3 against this opponent
  venue: [season: number, score: number][]; // his last 3 at this ground
  this_season?: [average: number, games: number] | null;
  last_season?: [average: number, games: number] | null;
};
export type FantasyEstimate = {
  fixture_id: string;
  player_id: string | null;
  name: string | null;
  status: string; // selected | bench | emergency | expected
  position: string | null;
  expected_tog: number | null;
  expected_score: number;
  p10: number;
  p50: number;
  p90: number;
  stats: Record<string, number>; // expected counts: kicks, handballs, marks, tackles, frees_for, ...
  team: string | null;
  // This round: the expected score adjusted for 5mm+ of rain at the ground (null or absent: none)
  wet_expected_score?: number | null;
  form?: FantasyForm | null; // This round only
  // This round only: points above or below their usual scores that players in his position score against his opponent
  dvp?: { position: string; diff: number } | null;
  // Client only (lib/weather.ts applyWet): the estimate as the model gave it, before the wet adjustment
  unadjusted?: FantasyEstimate;
  start_time: string | null; // ISO 8601, UTC
  opponent: string | null;
  home?: boolean | null; // next game: his club at home
  round?: number | null; // backtest next game: its round
  actual_score?: number | null; // backtest next game: what he scored
};

/** An AFL.com.au injury list entry, as printed. */
export type InjuryNote = {
  injury: string;
  estimated_return: string;
  updated_date: string; // "YYYY-MM-DD": the list's "Updated:" date
  kind: "test" | "tbc" | "weeks" | "season";
};

export type FantasyPlayerDetail = {
  season: number;
  player_id: string;
  rounds: FantasyRoundRow[];
  history: FantasyHistoryRow[];
  games: FantasyGameRow[];
  next_game: FantasyEstimate | null;
  injury?: InjuryNote | null;
};

export type FantasyFixture = {
  fixture_id: string;
  start_time: string; // ISO 8601, UTC
  home: string;
  away: string;
  venue: string | null;
  home_win_prob: number | null;
  pred_home_margin: number | null; // the same stored tip's predicted home margin
  home_score: number | null; // once played; null until then
  away_score: number | null;
  weather: FixtureWeather | null; // rain and wind at the ground on the day; null for a roofed ground or no data
};

/** Daily weather at a fixture's ground (Open-Meteo): observed once the archive has the day, else the forecast. */
export type FixtureWeather = { kind: "observed" | "forecast"; rain_mm: number | null; wind_kmh: number | null };

export type FantasyRound = {
  season: number; round: number; fixtures: FantasyFixture[]; games: FantasyEstimate[];
  dvp_season?: number | null; // the season the match-ups (`dvp`) are from
  dvp_rounds?: number | null; // rounds of this season behind them; null when they are last season's
};

export const getFantasySeasons = () => get<FantasySeason[]>("/api/fantasy/seasons");
export const getFantasyBoard = (p: {
  // The API orders by these three only (no AF projection) and takes no "ALL" position: see boardQuery.
  season: number; round?: number; sort?: "avg" | "total" | "vorp"; position?: "DEF" | "MID" | "RUC" | "FWD";
  league_size?: number;
  def?: number; mid?: number; ruc?: number; fwd?: number; bench?: number; flex?: number; basis?: "round" | "game";
}) => get<FantasyBoard>("/api/fantasy/players", p);
/** `round`: the after-round the page looks from (a backtest season's next game is his first game after it). */
export const getFantasyPlayer = (p: { season: number; playerId: string; round?: number }) =>
  get<FantasyPlayerDetail>("/api/fantasy/player", {
    season: p.season, player_id: p.playerId, ...(p.round === undefined ? {} : { round: p.round }),
  });
export const getFantasyRound = (p: { season: number; round: number }) => get<FantasyRound>("/api/fantasy/round", p);

export type TrendSeason = { season: number; source: Source; rounds: number[] };
export type TrendDriver = { measure: string; season: number | null; recent: number | null };
export type TrendRow = {
  rank: number; player_id: string; name: string; team: string; positions: string[]; games: number;
  season_value: number | null; recent_value: number | null; gap: number | null;
  impact: number | null; // expected lasting change in points; null pre-season or without an adopted model
  unusual: number; drivers: TrendDriver[]; projected_avg: number | null;
  prior_games: number; // games of last season in his season baseline
  last_round: number | null; games_missed: number; // his last game's round; club games since
};
export type TrendBoard = {
  season: number; round: number; source: Source; window: number; view: string; measure: string | null;
  direction: "up" | "down"; ranking: "impact" | "size" | "gap"; total: number; rows: TrendRow[];
};

export const getTrendSeasons = () => get<TrendSeason[]>("/api/fantasy/trends/seasons");
export const getTrends = (p: {
  season: number; round?: number; window?: number; view?: string; measure?: string; direction?: "up" | "down";
  position?: string; q?: string; limit?: number;
}) => get<TrendBoard>("/api/fantasy/trends", p);

// Fantasy data (spec 2026-12-24-fantasy-role-data): fantasy points, CBAs, kick-ins and ruck contests per player per round.
export type RoleSeason = { season: number; latest_round: number };
export type RoleRound = { round: number; label: string };
export type RoleCell = {
  round: number;
  status: "played" | "dnp" | "bye";
  count: number | null;
  share: number | null; // CBAs: of the club's centre bounces; fantasy, kick-ins, ruck: of the club's total
  play_on: number | null; // kick-ins only
  hitouts: number | null; // ruck contests only
};
export type RolePlayer = {
  player_id: string;
  name: string;
  team: string; // AFL Tables name of the club he played for most recently
  games: number;
  avg_share: number | null;
  avg_count: number | null;
  play_on_pct: number | null;
  hitout_pct: number | null; // season hitouts ÷ ruck contests (ruck contests only)
  total: number;
  total_play_on: number | null;
  total_hitouts: number | null;
  cells: RoleCell[]; // aligned with RoleBoard.rounds
};
export type RoleBoard = {
  season: number; stat: "fantasy" | "cba" | "kickins" | "ruck"; team: string | null; rounds: RoleRound[]; players: RolePlayer[];
};

/** Defence vs position: how AFL Fantasy players score against each club. */
export type DvpPosition = "ALL" | "DEF" | "MID" | "RUC" | "FWD";
export type DvpFigures = {
  avg: number | null; // average score of the opposing players
  diff: number | null; // average difference from those players' own usual scores
  scores: number;
};
export type DvpCell = {
  position: DvpPosition;
  season: DvpFigures;
  last: DvpFigures; // the club's last five games
  rounds: (DvpFigures & { opponent: string | null })[]; // aligned with DvpBoard.rounds; no opponent = bye
};
export type DvpTeam = { team: string; games: number; cells: DvpCell[] };
export type DvpBoard = {
  season: number; rounds: RoleRound[]; league: Record<DvpPosition, number | null>; teams: DvpTeam[];
};

/** Bye planner: the clubs off in each round and the top players who miss it. */
export type ByePlayer = {
  rank: number; player_id: string; name: string; team: string; positions: string[]; avg: number | null;
};
export type ByeRound = { round: number; first_date: string; last_date: string; clubs: string[]; players: ByePlayer[] };
export type ByeClub = { team: string; byes: number[] };
export type ByeBoard = {
  season: number;
  round: number; // the projection used: after this round (-1 = pre-season)
  top: number;
  rounds: ByeRound[]; // rounds with a bye only
  clubs: ByeClub[];
  opening_round: string[]; // clubs that played in it; empty in a season without one
  doubles: { round: number; clubs: string[] }[]; // clubs with two games in a round
};

export const getByes = (p: { season?: number }) => get<ByeBoard>("/api/fantasy/byes", p);
export const getDvp = (p: { season?: number }) => get<DvpBoard>("/api/fantasy/dvp", p);
export const getRoleSeasons = () => get<RoleSeason[]>("/api/fantasy/roles/seasons");
export const getRoles = (p: { season?: number; stat?: string; team?: string }) =>
  get<RoleBoard>("/api/fantasy/roles", p);

/** DPP watch: the role a player has been playing, against his AFL Fantasy positions. */
export type PlayedRole = "DEF" | "INS" | "OUT" | "RUC" | "FWD"; // INS / OUT: inside / outside midfield
export type ListedPosition = "DEF" | "MID" | "RUC" | "FWD";
/** Teammates whose absence may explain a new role: who did the job, and the player's share of it with and without the first. */
export type RoleReason = {
  job: "centre_bounces" | "ruck_contests" | "kick_ins";
  with_share: number; without_share: number;
  players: { name: string; status: "injured" | "left" | "out"; injury: string | null; estimated_return: string | null }[];
};
export type RoleSwap = { name: string; role: PlayedRole }; // a teammate who moved the other way, and what he plays now
export type OutOfPositionPlayer = {
  player_id: string; name: string; team: string;
  listed: ListedPosition[];
  role: PlayedRole;
  evidence: "strong" | "possible"; // team sheet and stats agree / only one of them
  group: "target" | "careful"; // the role usually scores more than his listed position / it doesn't
  named: ListedPosition | null; // position named in for more than half of the window
  named_games: number;
  games: number;
  last_round: number;
  cba_share: number | null; ruck_share: number | null; kick_in_share: number | null;
  stops: number | null; shots: number | null; // intercepts + spoils, goals + behinds, a game
  recent_avg: number;
  compared_with: ListedPosition;
  was: "INS" | "OUT" | null; // compared as a midfielder: the kind he was before
  reason: RoleReason | null; // null: nothing clear
  swap: RoleSwap | null;
};
export type OutOfPositionBoard = {
  season: number; round: number; window: number; typical: Record<ListedPosition, number | null>; players: OutOfPositionPlayer[];
};
export type OutOfPositionSeason = { season: number; rounds: number[]; updates: number[] }; // updates: rounds AFL Fantasy's followed

export type UpdateCall = "strong" | "possible" | "earlier" | "missed" | "unlisted";
export type PositionGain = {
  player_id: string; name: string; team: string;
  before: ListedPosition[]; // empty: no AFL Fantasy positions on record before
  after: ListedPosition[];
  position: ListedPosition | null; // the one added
  call: UpdateCall;
  role: PlayedRole | null; // the role DPP watch flagged
  flagged_round: number | null; // the last board that flagged it
  reason: RoleReason | null; // as at that board; null: nothing clear, or never flagged
  swap: RoleSwap | null;
};
/** not_given: flagged just before the update, but not given that position in it. */
export type PositionUpdate = { after_round: number; not_given: number; gained: PositionGain[] };
export type PositionUpdates = { season: number; window: number; updates: PositionUpdate[] };

export const getOutOfPositionSeasons = () => get<OutOfPositionSeason[]>("/api/fantasy/out-of-position/seasons");
export const getOutOfPosition = (p: { season?: number; round?: number; window?: number }) =>
  get<OutOfPositionBoard>("/api/fantasy/out-of-position", p);
export const getPositionUpdates = (p: { season?: number; window?: number }) =>
  get<PositionUpdates>("/api/fantasy/out-of-position/updates", p);

// With / without (/fantasy/with-without): teammates' numbers in the games a player missed.
export type WithWithoutPlayer = {
  player_id: string; name: string;
  team: string; // the club he last played for
  games: number; missed: number; avg: number | null; // this season and last
  left: boolean; now: string | null; // off the club's list, and the club whose list he is on instead
};
export type WithWithoutPlayers = { season: number; players: WithWithoutPlayer[] };
type WithWithoutShares = { cba_share: number | null; kick_in_share: number | null; ruck_share: number | null };
export type WithWithoutFigures = WithWithoutShares & { games: number; avg: number };
export type WithWithoutGame = WithWithoutShares & { season: number; round: string; opponent: string; fantasy: number | null };
export type WithWithoutRow = {
  player_id: string; name: string; left: boolean; now: string | null; positions: string[];
  together: WithWithoutFigures; without: WithWithoutFigures;
  diff: number; likely: number;
  without_games: WithWithoutGame[]; // newest first, at most 20
};
export type WithWithoutBoard = {
  view: "benefits" | "player"; back: "1" | "2" | "3" | "all"; first_season: number; season: number;
  player: WithWithoutPlayer; missed: number | null; rows: WithWithoutRow[];
};
export const getWithWithoutPlayers = () => get<WithWithoutPlayers>("/api/fantasy/with-without/players");
export const getWithWithout = (p: { view?: string; player: string; back?: string }) =>
  get<WithWithoutBoard>("/api/fantasy/with-without", p);

/** AFL Fantasy Classic: prices are AFL Fantasy's, every other figure ours. */
export type ClassicAhead = { price: number; change: number; low: number; high: number };
export type ClassicPlayer = {
  player_id: string; name: string; team: string; positions: string[];
  price: number;
  last_change: number | null; // since the round before; null pre-season
  priced_at: number | null; // the average his price stands for
  avg: number | null; // projected average over the games left
  value: number | null; // avg - priced_at
  games: number | null;
  breakeven: number | null;
  owned?: number | null; // % of AFL Fantasy's teams with him
  ahead: (ClassicAhead | null)[]; // one per ClassicBoard.ahead
};
export type ClassicBoard = {
  season: number;
  round: number; // the projection: after this round (-1 = pre-season)
  price_round: number;
  as_at: string;
  old: boolean; // the prices have missed a round
  ahead: number[]; // the projected prices are after these rounds
  players: ClassicPlayer[];
};
export const getClassic = () => get<ClassicBoard>("/api/fantasy/classic", {});

/** What the Classic squad solver needs (lib/classic-squad), for the latest season. */
export type ClassicSquadPlayer = {
  player_id: string; name: string; team: string; positions: string[];
  price: number; // AFL Fantasy's
  avg: number | null; // our projected average over the games left
  owned?: number | null; // % of AFL Fantasy's teams with him
  recent: number[]; // his latest scores this season, latest first
  last_change?: number | null; // the real price change after the last round
  breakeven?: number | null; // the score that keeps his price the same
  season_avg?: number | null; // home-and-away average in the board's `avg_season`
  gain: number | null; // projected price change by the end of round `ahead`
  gains?: (number | null)[]; // the same by the end of each of the next six `rounds`; [] when price figures are off
  games: ([chance: number, score: number] | null)[]; // one per `rounds`: score if he plays; null on a bye
  // One per `past.rounds`: his price for it, its real change after it, what we projected, what he scored, his time on ground
  // (%; missing from an older API).
  past?: [price: number | null, change: number | null, projected: number | null, scored: number | null,
    ground?: number | null][];
};
export type ClassicSquadFixture = { opponent: string; home: boolean; start?: string };
export type ClassicSquadBoard = {
  season: number;
  round: number; // the projection: after this round (-1 = pre-season)
  as_at: string;
  old: boolean; // the prices have missed a round
  rules: {
    cap: number;
    squad: Record<string, number>; // places in each line, bench included; one utility besides
    field: Record<string, number>; // of them on field
    bye_rounds: number[]; // rounds left when only the best `bye_best` scores count
    bye_best: number;
  };
  rounds: number[]; // still to start
  trades?: number[]; // allowed before each of `rounds`
  next_start?: string | null; // the first bounce of the first of them
  avg_season?: number; // last season until this one has scores
  past?: { // the rounds started, from Round 1; `scored`: their scores are in
    rounds: { round: number; bye: boolean; scored: boolean }[];
    fixtures: Record<string, (ClassicSquadFixture | null)[]>;
  };
  ahead: number | null; // null: price figures are off
  magic: number | null; // dollars per point of average, now
  magic_ahead: number[]; // projected, one per `rounds`; [] when not known
  sheets: string[]; // clubs whose team sheet is out for the first of `rounds`
  fixtures: Record<string, (ClassicSquadFixture | null)[]>; // club -> one per `rounds`; null on a bye
  players: ClassicSquadPlayer[];
};
export const getClassicSquad = () => get<ClassicSquadBoard>("/api/fantasy/classic/squad", {});
