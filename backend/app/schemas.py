from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Source = Literal["live", "backtest"]


class Result(BaseModel):
    home_score: int
    away_score: int
    home_margin: int
    tip_correct: bool
    margin_error: float           # |predicted home margin - actual home margin|
    bits: float                   # Monash bits for this game


class LineupNote(BaseModel):
    team: str                     # AFL Tables name
    player: str
    # against the team's last game; "in" only on rows written before back/new existed
    change: Literal["out", "left", "back", "new", "out_since", "in"]
    elo: float | None             # effect on the team's strength, Elo points; null for out_since
    since: str | None = None      # out_since: round of his last game for the club ("2026 R20")


class MarketTip(BaseModel):
    """The betting market's tip (Squiggle's "Punters": a consensus of bookmakers' odds). Display only."""
    tip: str                      # AFL Tables name; home at 50%, as our own tipping rule
    home_win_prob: float
    pred_home_margin: float | None
    tip_correct: bool | None      # null until played (a draw counts as correct)
    margin_error: float | None
    bits: float | None


class Game(BaseModel):
    fixture_id: str
    start_time: datetime
    time_confirmed: bool          # false while the AFL lists a provisional date
    venue: str | None             # AFL Tables name; null while to be confirmed
    home_team: str                # AFL Tables names (e.g. "Footscray" for the Western Bulldogs)
    away_team: str
    tip: str
    home_win_prob: float
    pred_home_margin: float
    pred_total: float | None = None      # predicted points, both sides; null: none stored
    margin_spread: float | None = None   # 10-90% margin range: points either side of pred_home_margin; null: none
    rain_points: float | None = None     # points already taken off pred_total for rain; null: none
    locked: bool                  # frozen at first bounce; never changes after
    home_elo: float               # the working behind the tip: pre-game Elo ratings and Venue Adjustment Index values
    away_elo: float               # (home_win_prob = 1 / (1 + 10^(-((home_elo + home_vai + home_lineup) - (away_elo + away_vai + away_lineup)) / 400)))
    home_vai: float
    away_vai: float
    home_lineup: float | None     # lineup adjustment, Elo points; strength = elo + vai + lineup (null: none)
    away_lineup: float | None
    lineup_source: Literal["sheet", "expected", "none"] | None
    lineup_notes: list[LineupNote]
    result: Result | None         # null until played
    market: MarketTip | None = None   # null when the market has no tip for the game
    highlights: list[Literal["game_of_round", "upset_watch"]] = []   # app/highlights.py
    weather: "FixtureWeather | None" = None   # rain and wind at the ground on the day; null: a roof, or no data


class RoundTips(BaseModel):
    season: int
    round_number: int
    round_name: str
    source: Source
    games: list[Game]


class Metrics(BaseModel):
    games: int
    tips_correct: int
    tip_accuracy: float | None
    bits_per_game: float | None
    mae: float | None


class Disagreed(BaseModel):
    """The scored games where our tip and the market's differ: who was right (a draw is neither's)."""
    games: int
    ours: int
    market: int
    draws: int


class RoundAccuracy(Metrics):
    round_number: int
    round_name: str
    market: Metrics | None = None   # the market on this round's scored games that it tipped; null if none
    disagreed: Disagreed | None = None   # null without market tips


class Accuracy(Metrics):
    season: int
    source: Source
    rounds: list[RoundAccuracy]
    market: Metrics | None = None   # the market's record on the same scored games (those it tipped); null if none
    disagreed: Disagreed | None = None


class SeasonInfo(BaseModel):
    season: int
    sources: list[Source]


class RoundInfo(BaseModel):
    round_number: int             # AFL API numbering: Opening Round = 0, finals follow the last H&A round
    round_name: str               # e.g. "Opening Round", "Round 1", "Grand Final"


class TeamRating(BaseModel):
    rank: int
    team: str
    rating: float


class Ratings(BaseModel):
    as_of: date | None            # date of the last match included
    config_name: str | None
    ratings: list[TeamRating]


class RatingGame(BaseModel):
    opponent: str                 # AFL Tables name
    venue: str                    # AFL Tables name
    score_for: int
    score_against: int
    date: date


class RatingPoint(BaseModel):
    slot: str                     # a RatingSlot key
    rating: float                 # Elo after the slot's game (before the first game for "start")
    change: float                 # rating change in this slot (0 for the start and byes)
    bye: bool
    game: RatingGame | None       # None for the start and byes


class RatingSlot(BaseModel):
    key: str                      # "start", "R0".."R24", "WF", "F1" (QF + EF), "SF", "PF", "GF"
    label: str                    # axis label: "Start", "OR", "1".."24", "WF", "F1", ...


class RatingTeam(BaseModel):
    team: str
    rating: float                 # latest rating in the season
    points: list[RatingPoint]


class RatingHistory(BaseModel):
    season: int
    as_of: date | None            # date of the last game included; None before the season's first game
    points_per_elo: float | None  # points of predicted margin per Elo point; None until predict_round.py stores it
    slots: list[RatingSlot]
    teams: list[RatingTeam]       # highest latest rating first


class Health(BaseModel):
    status: Literal["ok"]
    database: Literal["ok"]


class LadderProjection(BaseModel):
    expected_wins: float
    expected_points: float
    expected_percentage: float
    finals: float                 # share of simulated seasons finishing inside the finals spots
    top4: float
    first: float
    positions: list[float]        # share finishing in each place, 1st first
    premier: float | None = None  # share winning the flag (finals_projections); null: none stored


class LadderTeam(BaseModel):
    rank: int
    team: str                     # AFL Tables name
    played: int
    wins: int
    losses: int
    draws: int
    points_for: int
    points_against: int
    percentage: float             # points for / points against x 100 (0 before a game is played)
    points: int
    rating: float | None            # Elo (see queries.ladder_ratings); None if not rated in the season
    projection: LadderProjection | None
    finished: int | None = None   # actual final home-and-away place; replays of completed seasons only
    rank_change: int | None = None   # places moved since the previous round (+ up); None until two rounds are played


class LadderRun(BaseModel):
    simulations: int
    generated_at: datetime


class Ladder(BaseModel):
    season: int
    finals_spots: int             # 10 from 2026 (7th-10th play the Wildcard round), 8 before
    as_of: date | None            # date of the last home-and-away result
    latest_round: str | None      # round name of that result (fixture seasons only)
    status: Literal["pre-season", "in-progress", "final"]
    projection_run: LadderRun | None
    points_per_elo: float | None
    after_round: int | None = None   # the stored projection shown: -1 pre-season, 0 Opening Round, 1-24
    source: Source | None = None
    final_round: int | None = None   # once the season is complete, its last home-and-away round (the final ladder)
    teams: list[LadderTeam]


class ChancesSlot(BaseModel):
    round: int                    # after_round: -1 pre-season, 0 Opening Round, home-and-away rounds, then finals weeks
    label: str                    # the axis: "Pre", "OR", "12", "WC", "W1", "SF", "PF", "GF"
    name: str                     # "Pre-season", "After Round 12", "After the semi-finals"


class ChancesPoint(BaseModel):
    """Shares of the simulated seasons. last8 = through the Wildcard round (the same as finals before 2026)."""
    round: int
    finals: float
    top4: float
    last8: float
    last6: float
    prelim: float
    grand_final: float
    premier: float


class ChancesTeam(BaseModel):
    team: str
    points: list[ChancesPoint]    # one per slot, in order


class LadderChances(BaseModel):
    season: int
    source: Source
    finals_spots: int
    simulations: int
    generated_at: datetime
    slots: list[ChancesSlot]
    teams: list[ChancesTeam]      # likeliest premier first, at the latest slot


class BrownlowSeason(BaseModel):
    season: int
    source: Source
    rounds: list[int]


class BrownlowPlayer(BaseModel):
    player_id: str
    name: str
    team: str
    votes_so_far: float           # expected votes from games already estimated
    expected_total: float
    low: float                    # 10th percentile of the simulated total
    high: float                   # 90th percentile
    p_win: float | None           # null when ineligible; shared wins count for each player
    p_top3: float
    ineligible: bool
    actual_votes: int | None      # once the season is counted


class BrownlowBoard(BaseModel):
    season: int
    round: int
    source: Source
    simulations: int
    generated_at: datetime
    players: list[BrownlowPlayer]


class BrownlowPoint(BaseModel):
    round: int
    expected_total: float
    p_win: float | None


class BrownlowRace(BaseModel):
    player_id: str
    name: str
    team: str
    points: list[BrownlowPoint]


class BrownlowHistory(BaseModel):
    season: int
    source: Source
    players: list[BrownlowRace]


class BrownlowTrendPoint(BaseModel):
    round: int
    p_win: float | None


class BrownlowCell(BaseModel):
    round: int
    status: Literal["played", "dnp", "bye", "awaiting", "projected"]
    expected_votes: float | None  # played: the round's estimate(s); projected: his share of the remaining votes
    actual_votes: int | None      # played cells once counted
    fixture_id: str | None        # played and awaiting cells


class BrownlowSheetPlayer(BrownlowPlayer):
    win_trend: list[BrownlowTrendPoint]
    cells: list[BrownlowCell]


class BrownlowSheet(BaseModel):
    season: int
    round: int
    source: Source
    simulations: int
    generated_at: datetime
    counted: bool
    winners: list[str]    # the counted season's Medal winner(s) (ties give several); empty until counted
    rounds: list[int]
    players: list[BrownlowSheetPlayer]


class BrownlowGamePlayer(BaseModel):
    player_id: str
    name: str
    team: str
    p3: float
    p2: float
    p1: float
    expected_votes: float
    actual_votes: int | None      # once counted
    outside_top: bool = False     # polled (or the picked player) but not among the game's top players by expected votes


class BrownlowGame(BaseModel):
    fixture_id: str
    start_time: datetime
    home_team: str
    away_team: str
    home_score: int | None
    away_score: int | None
    home_win_prob: float | None  # the stored tip's (the estimates' source, else the other source); null if none
    players: list[BrownlowGamePlayer]


class BrownlowGames(BaseModel):
    season: int
    round: int
    source: Source
    counted: bool
    games: list[BrownlowGame]


class FantasySeason(BaseModel):
    season: int
    source: str
    rounds: list[int]


class FantasySettings(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    league_size: int
    def_: int = Field(alias="def")     # "def" is a Python keyword
    mid: int
    ruc: int
    fwd: int
    flex: int = 0
    bench: int
    sort: str
    basis: str = "round"


class InjuryNote(BaseModel):
    injury: str                   # as printed, e.g. "Hamstring"
    estimated_return: str         # as printed, e.g. "2-3 weeks"
    updated_date: date            # the injury list's "Updated:" date
    kind: str                     # test, tbc, weeks, season


class FantasyPlayerRow(BaseModel):
    player_id: str
    name: str
    team: str                     # AFL Tables name (e.g. "Footscray"); the frontend maps it for display
    positions: list[str]
    position_fallback: bool
    games_so_far: int
    avg_so_far: float | None
    expected_games_remaining: float
    expected_rest_avg: float | None
    expected_season_avg: float | None
    expected_season_total: float
    season_avg_p10: float | None
    season_avg_p90: float | None
    season_total_p10: float
    season_total_p90: float
    chance_next: float | None
    af_proj_avg: float | None
    af_status: str | None
    last_season_avg: float | None = None    # home-and-away average last season (any club); None with no games
    last_season_games: int = 0
    p_avg_100: float | None = None          # chance of a 100+ season average if he plays 10+ games
    injury: InjuryNote | None = None
    adp: dict[str, float | None] = {}      # per platform (ADP_PLATFORMS), None when not listed
    market_rank: int                       # place in the mock draft's blended market order, 1 = first
    ppr: float
    vorp: float
    vorp_position: str | None
    rank: int


class FantasyBoard(BaseModel):
    season: int
    round: int
    source: str
    remaining_rounds: int
    settings: FantasySettings
    players: list[FantasyPlayerRow]


class FantasyRoundRow(BaseModel):
    round: int
    bye: bool
    fixture_id: str | None
    opponent: str | None
    chance_of_playing: float
    expected_score: float | None
    score_sd: float | None
    home: bool | None = None  # his club at home in that round's game; None for a bye


class FantasyHistoryRow(BaseModel):
    after_round: int
    expected_season_avg: float | None
    season_avg_p10: float | None
    season_avg_p90: float | None
    expected_games_remaining: float


class FantasyGameRow(BaseModel):
    round: int
    date: date
    fantasy_points: int | None
    time_on_ground: int | None
    opponent: str | None = None
    home: bool | None = None  # his club at home


class FantasyForm(BaseModel):
    """What he scored before the game, latest first (home-and-away games since 2012)."""
    last: list[int]                     # his last 5
    opponent: list[tuple[int, int]]     # (season, score), his last 3 against this opponent
    venue: list[tuple[int, int]]        # (season, score), his last 3 at this ground
    this_season: tuple[float, int] | None = None   # (average, games) so far
    last_season: tuple[float, int] | None = None


class MatchUp(BaseModel):
    """How players in his position have scored against his opponent (as /api/fantasy/dvp's season figure)."""
    position: str                       # DEF / MID / RUC / FWD
    diff: float                         # points above (+) or below their usual scores


class FantasyEstimateRow(BaseModel):
    fixture_id: str
    player_id: str | None = None
    name: str | None = None
    status: str
    position: str | None = None
    expected_tog: float | None = None
    expected_score: float
    p10: float
    p50: float
    p90: float
    stats: dict[str, float]
    team: str | None = None
    # This round: the expected score adjusted for 5mm+ of rain at the ground (null: dry, roofed or no weather)
    wet_expected_score: float | None = None
    form: FantasyForm | None = None  # This round only
    dvp: MatchUp | None = None       # This round only
    start_time: datetime | None = None
    opponent: str | None = None
    home: bool | None = None  # next game: his club at home
    round: int | None = None          # backtest next game: its round
    actual_score: float | None = None  # backtest next game: what he scored


class FantasyPlayerDetail(BaseModel):
    season: int
    player_id: str
    rounds: list[FantasyRoundRow]
    history: list[FantasyHistoryRow]
    games: list[FantasyGameRow]
    next_game: FantasyEstimateRow | None
    injury: InjuryNote | None = None  # on the injury list in force (see /api/fantasy/players)


class FantasyFixture(BaseModel):
    fixture_id: str
    start_time: datetime
    home: str
    away: str
    venue: str | None
    home_win_prob: float | None
    pred_home_margin: float | None  # the same stored tip's predicted home margin
    home_score: int | None          # once played (the fixture's linked match); null until then
    away_score: int | None
    highlights: list[Literal["game_of_round", "upset_watch"]] = []   # app/highlights.py
    weather: "FixtureWeather | None" = None   # rain and wind at the ground on the day; null: a roof, or no data


class FixtureWeather(BaseModel):
    kind: Literal["observed", "forecast"]   # observed (the archive) once the day is in, else the latest forecast
    rain_mm: float | None                   # daily rain at the ground, mm (the wet tag: 5mm+)
    wind_kmh: float | None                  # daily maximum wind, km/h


class FantasyRound(BaseModel):
    season: int
    round: int
    fixtures: list[FantasyFixture]
    games: list[FantasyEstimateRow]
    dvp_season: int | None = None    # the season the match-ups (`dvp`) are from
    dvp_rounds: int | None = None    # rounds of this season behind them; None when they are last season's


class TrendSeason(BaseModel):
    season: int
    source: str
    rounds: list[int]


class TrendDriver(BaseModel):
    measure: str
    season: float | None
    recent: float | None


class TrendRow(BaseModel):
    rank: int
    player_id: str
    name: str
    team: str
    positions: list[str]
    games: int
    season_value: float | None   # movers: fantasy points
    recent_value: float | None
    gap: float | None
    impact: float | None         # expected lasting change in points; None pre-season or without an adopted model
    unusual: float
    drivers: list[TrendDriver]
    projected_avg: float | None  # his expected season average at that point
    prior_games: int             # last season's games in his season baseline (early season)
    last_round: int | None       # round of his last game in the season the measures come from
    games_missed: int            # his club's games after his last game, up to the as-of round


class TrendBoard(BaseModel):
    season: int
    round: int
    source: str
    window: int
    view: str
    measure: str | None
    direction: str
    ranking: str                 # impact / size / gap
    total: int
    rows: list[TrendRow]


class RoleSeason(BaseModel):
    season: int
    latest_round: int


class RoleRound(BaseModel):
    round: int
    label: str                   # "OR", "R1", ...


class RoleCell(BaseModel):
    round: int
    status: str                  # played / dnp / bye
    count: int | None            # CBAs, kick-ins or ruck contests that game (None unrecorded, or not played)
    share: float | None          # CBAs: of the club's centre bounces; fantasy, kick-ins, ruck: of the club's total; None if 0
    play_on: int | None          # kick-ins played on (kick-ins only)
    hitouts: int | None          # hitouts (ruck contests only)


class RolePlayer(BaseModel):
    player_id: str
    name: str
    team: str                    # the club he played for most recently this season (AFL Tables name)
    games: int
    avg_share: float | None
    avg_count: float | None
    play_on_pct: float | None
    hitout_pct: float | None     # season hitouts ÷ ruck contests (ruck contests only)
    total: int
    total_play_on: int | None
    total_hitouts: int | None
    cells: list[RoleCell]        # aligned with RoleBoard.rounds


class RoleBoard(BaseModel):
    season: int
    stat: str
    team: str | None
    rounds: list[RoleRound]
    players: list[RolePlayer]


class DvpFigures(BaseModel):
    avg: float | None            # average AFL Fantasy score of the opposing players (None: none faced)
    diff: float | None           # average difference from those players' own usual scores
    scores: int                  # player scores behind it


class DvpRound(DvpFigures):
    opponent: str | None         # whose players scored (None = bye)


class DvpCell(BaseModel):
    position: str                # ALL / DEF / MID / RUC / FWD
    season: DvpFigures
    last: DvpFigures             # the club's last five games
    rounds: list[DvpRound]       # aligned with DvpBoard.rounds


class DvpTeam(BaseModel):
    team: str                    # AFL Tables name
    games: int
    cells: list[DvpCell]


class DvpBoard(BaseModel):
    season: int
    rounds: list[RoleRound]
    league: dict[str, float | None]   # league average score per position
    teams: list[DvpTeam]


class OutOfPositionSeason(BaseModel):
    season: int
    rounds: list[int]            # -1 = pre-season, then the rounds played
    updates: list[int]           # rounds AFL Fantasy's position updates followed


class MissingTeammate(BaseModel):
    name: str
    status: Literal["injured", "left", "out"]    # on the injury list / no longer at the club / neither
    injury: str | None
    estimated_return: str | None


class RoleReason(BaseModel):
    job: Literal["centre_bounces", "ruck_contests", "kick_ins"]
    with_share: float            # the player's share of the club's, in games with the first teammate and since
    without_share: float
    players: list[MissingTeammate]    # who used to do it, the one who did most first


class RoleSwap(BaseModel):
    name: str                    # the teammate who moved the other way
    role: str                    # what he plays now: the player's old role


class OutOfPositionPlayer(BaseModel):
    player_id: str
    name: str
    team: str
    listed: list[str]            # his AFL Fantasy positions
    role: str                    # what he has been playing: DEF / INS / OUT (inside, outside midfield) / RUC / FWD
    evidence: str                # strong (team sheet and stats agree) / possible (one of them)
    group: str                   # target (the role usually scores more than his listed position) / careful
    named: str | None            # position named in at least 3 of the games (None: no clear one)
    named_games: int
    games: int                   # games looked at (up to 5)
    last_round: int
    cba_share: float | None      # averages over those games
    ruck_share: float | None
    kick_in_share: float | None
    stops: float | None          # intercepts + spoils a game
    shots: float | None          # goals + behinds a game
    recent_avg: float
    compared_with: str           # the listed position his score is set against (his best-paying one)
    was: Literal["INS", "OUT"] | None      # compared as a midfielder: the kind he was before
    reason: RoleReason | None    # teammates whose absence may explain the role (role_reasons.py); None: no clear one
    swap: RoleSwap | None        # a teammate who moved the other way at the same time


class OutOfPositionBoard(BaseModel):
    season: int
    round: int
    window: int                        # judged on the last 3, 5 or 8 games
    typical: dict[str, float | None]   # average score of the players listed at each position
    players: list[OutOfPositionPlayer]


class PositionGain(BaseModel):
    player_id: str
    name: str
    team: str
    before: list[str]            # AFL Fantasy positions before the update (empty: none on record)
    after: list[str]
    position: str | None         # the position added (None: no positions before)
    call: Literal["strong", "possible", "earlier", "missed", "unlisted"]     # out_of_position.check_update
    role: str | None             # the role we flagged
    flagged_round: int | None    # the last board that flagged it
    reason: RoleReason | None    # why, as at that board (None: nothing clear, or never flagged)
    swap: RoleSwap | None


class PositionUpdate(BaseModel):
    after_round: int
    not_given: int               # players flagged just before the update who weren't given that position in it
    gained: list[PositionGain]


class PositionUpdates(BaseModel):
    season: int
    window: int
    updates: list[PositionUpdate]    # newest first


class WithWithoutPlayer(BaseModel):
    player_id: str
    name: str
    team: str                    # the club he last played for (AFL Tables name)
    games: int                   # for that club, this season and last
    missed: int                  # of its games since his first
    avg: float | None
    left: bool                   # no longer on that club's list
    now: str | None              # the club whose list he is on instead (None: still there, or on nobody's)


class WithWithoutPlayers(BaseModel):
    season: int                  # the latest season played
    players: list[WithWithoutPlayer]


class WithWithoutFigures(BaseModel):
    games: int
    avg: float | None
    cba_share: float | None      # averages per game, as on Fantasy data
    kick_in_share: float | None
    ruck_share: float | None


class WithWithoutGame(BaseModel):
    season: int
    round: str                   # "OR", "R1", ...
    opponent: str
    fantasy: int | None
    cba_share: float | None
    kick_in_share: float | None
    ruck_share: float | None


class WithWithoutRow(BaseModel):
    player_id: str               # the teammate
    name: str
    left: bool
    now: str | None              # as for the player
    positions: list[str]
    together: WithWithoutFigures
    without: WithWithoutFigures
    diff: float                  # average without minus average with
    likely: float                # the part of it that is usually down to the absence
    without_games: list[WithWithoutGame]   # newest first, at most 20


class WithWithoutBoard(BaseModel):
    view: Literal["benefits", "player"]
    back: str                    # look-back: 1, 2 or 3 seasons, or all
    first_season: int
    season: int
    player: WithWithoutPlayer
    missed: int | None           # of his club's games since his first, in the look-back (None: he played none)
    rows: list[WithWithoutRow]


class ByePlayer(BaseModel):
    rank: int                    # by projected season average
    player_id: str
    name: str
    team: str
    positions: list[str]
    avg: float | None


class ByeRound(BaseModel):
    round: int
    first_date: date
    last_date: date
    clubs: list[str]             # with no game that round (AFL Tables names)
    players: list[ByePlayer]     # the top players at those clubs, best first


class ByeClub(BaseModel):
    team: str
    byes: list[int]


class ByeDouble(BaseModel):
    round: int
    clubs: list[str]             # with two games that round


class ByeBoard(BaseModel):
    season: int
    round: int                   # the projection used: after this round (-1 = pre-season)
    top: int                     # how many players are counted
    rounds: list[ByeRound]       # rounds with a bye only
    clubs: list[ByeClub]
    opening_round: list[str]     # clubs that played in it; empty in a season without one
    doubles: list[ByeDouble]


class ClassicAhead(BaseModel):
    price: float
    change: float                # from the current price
    low: float                   # 10% and 90% of simulated seasons
    high: float


class ClassicPlayer(BaseModel):
    player_id: str
    name: str
    team: str
    positions: list[str]
    price: int                   # AFL Fantasy's
    last_change: int | None      # since the round before; None pre-season
    priced_at: float | None      # the average his price stands for
    avg: float | None            # our projected average over the games left
    value: float | None          # avg - priced_at
    games: float | None          # projected games left
    breakeven: float | None
    owned: float | None          # % of AFL Fantasy's teams with him
    ahead: list[ClassicAhead | None]     # one per ClassicBoard.ahead


class ClassicBoard(BaseModel):
    season: int
    round: int                   # the projection: after this round (-1 = pre-season)
    price_round: int             # the round the prices are for
    as_at: datetime
    old: bool                    # the prices have missed a round
    ahead: list[int]             # the projected prices are after these rounds
    players: list[ClassicPlayer]


class ClassicSquadRules(BaseModel):
    cap: int
    squad: dict[str, int]        # places in each line, bench included; one utility besides
    field: dict[str, int]        # of them on field
    bye_rounds: list[int]        # rounds left when only the best bye_best scores count
    bye_best: int


class ClassicSquadPlayer(BaseModel):
    player_id: str
    name: str
    team: str
    positions: list[str]
    price: int                   # AFL Fantasy's
    avg: float | None            # our projected average over the games left
    owned: float | None          # % of AFL Fantasy's teams with him
    recent: list[float]          # his latest scores this season, latest first
    last_change: int | None      # the real price change after the last round
    breakeven: float | None      # the score that keeps his price the same; None when price figures are off
    season_avg: float | None     # home-and-away average in ClassicSquadBoard.avg_season
    gain: int | None             # projected price change by ClassicSquadBoard.ahead
    gains: list[int | None]      # the same by the end of each of the next six `rounds`; [] when price figures are off
    games: list[tuple[float, float] | None]      # per round: chance of playing, score if he plays; None on a bye
    # Per round of ClassicSquadPast.rounds: his price for it, its real change after it, what we projected, what he scored
    # and his time on ground (%).
    past: list[tuple[int | None, int | None, float | None, float | None, float | None]]


class ClassicSquadFixture(BaseModel):
    opponent: str
    home: bool
    start: datetime


class ClassicSquadPastRound(BaseModel):
    round: int
    bye: bool                    # only the best bye_best scores counted
    scored: bool                 # its scores are in


class ClassicSquadPast(BaseModel):
    rounds: list[ClassicSquadPastRound]                       # started, from Round 1
    fixtures: dict[str, list[ClassicSquadFixture | None]]     # club -> its game per round; None on a bye


class ClassicSquadBoard(BaseModel):
    season: int
    round: int                   # the projection: after this round (-1 = pre-season)
    as_at: datetime
    old: bool                    # the prices have missed a round
    rules: ClassicSquadRules
    rounds: list[int]            # still to start
    trades: list[int]            # allowed before each of `rounds`
    next_start: datetime | None  # the first bounce of the first of them
    avg_season: int              # the season of the players' season_avg: last season until this one has scores
    past: ClassicSquadPast
    ahead: int | None            # gains are to the end of this round; None: price figures are off
    magic: float | None          # dollars per point of average, now
    magic_ahead: list[float]     # projected, per round of `rounds`; [] when not known
    sheets: list[str]            # clubs whose team sheet is out for the first of `rounds`
    fixtures: dict[str, list[ClassicSquadFixture | None]]     # club -> its game per round of `rounds`; None on a bye
    players: list[ClassicSquadPlayer]
