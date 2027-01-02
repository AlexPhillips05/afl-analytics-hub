"""What the season model, the new-player model and the in-season step add to past next-game projections, as
project_fantasy.py adds them to live ones, from what was known before each game. Pure."""
import numpy as np
import pandas as pd

from fantasy_projection.in_season import InSeason, before_each, row_multipliers
from fantasy_projection.low_minutes import low_minutes_games
from fantasy_projection.new_players import next_game_multipliers as new_player_multipliers
from fantasy_projection.season_model import next_game_multipliers


def season_shift(rows: pd.DataFrame, shifts: dict) -> pd.Series:
    """Points to add to each row (player_id, season, date, is_final), on its index. `shifts`: season -> [(as-of date,
    player_id -> points)] in date order; a game takes the last point before its day. Finals take none, as live: the
    season projections cover home-and-away games only."""
    out = pd.Series(0.0, index=rows.index)
    for season, points in shifts.items():
        home_and_away = (rows["season"] == season) & ~rows["is_final"].astype(bool)
        dates = [pd.Timestamp(day) for day, _ in points]
        for i, (_, shift) in enumerate(points):
            after = home_and_away & (rows["date"] > dates[i])
            if i + 1 < len(points):
                after &= rows["date"] <= dates[i + 1]
            out[after] = rows.loc[after, "player_id"].map(shift).fillna(0.0).astype(float)
    return out


def career_games(games: pd.DataFrame) -> pd.Series:
    """AFL games each player had played before each of his played games, on the index of `games`."""
    played = games[games["played"].astype(bool)].sort_values(["date", "game_key"], kind="stable")
    return played.groupby("player_id").cumcount().reindex(games.index)


def season_multipliers(expected_score, rows: pd.DataFrame, shifts: dict) -> np.ndarray:
    """The season model's multiplier per row."""
    points = season_shift(rows, shifts).reset_index(drop=True)
    return next_game_multipliers(expected_score, points.index, points)


def new_multipliers(expected_score, rows: pd.DataFrame, averages: dict, k: float) -> np.ndarray:
    """The new-player model's multiplier per row (with career_games). `averages`: season -> player_id -> average."""
    e, out = np.asarray(expected_score, float), np.ones(len(rows))
    for season, average in averages.items():
        at = (rows["season"] == season).to_numpy()
        players = pd.DataFrame({"new_average": rows.loc[at, "player_id"].map(average).astype(float),
                                "career_games": rows.loc[at, "career_games"]})
        out[at] = new_player_multipliers(e[at], players, k, int(season))
    return out


def in_season_multipliers(expected_score, rows: pd.DataFrame, games: pd.DataFrame, s: InSeason) -> np.ndarray:
    """The in-season step's multiplier per row (game_key, player_id, season, is_final). `games`: every played game; a
    row's average so far counts only the ones before it."""
    keys = ["game_key", "player_id"]
    form = before_each(games, low_minutes_games(games)).set_axis(pd.MultiIndex.from_frame(games[keys]))
    form = form.reindex(pd.MultiIndex.from_frame(rows[keys]))
    if form["in_games"].isna().any():
        raise ValueError(f"{int(form['in_games'].isna().sum())} next-game projections have no game")
    return row_multipliers(expected_score, rows, form, s)
