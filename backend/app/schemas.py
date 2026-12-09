from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

Source = Literal["live", "backtest"]


class Result(BaseModel):
    home_score: int
    away_score: int
    home_margin: int
    tip_correct: bool
    margin_error: float           # |predicted home margin - actual home margin|
    bits: float                   # Monash bits for this game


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
    locked: bool                  # frozen at first bounce; never changes after
    home_elo: float               # the working behind the tip: pre-game Elo ratings and Venue Adjustment Index values
    away_elo: float               # (home_win_prob = 1 / (1 + 10^(-((home_elo + home_vai) - (away_elo + away_vai)) / 400)))
    home_vai: float
    away_vai: float
    result: Result | None         # null until played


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


class RoundAccuracy(Metrics):
    round_number: int
    round_name: str


class Accuracy(Metrics):
    season: int
    source: Source
    rounds: list[RoundAccuracy]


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


class Health(BaseModel):
    status: Literal["ok"]
    database: Literal["ok"]
