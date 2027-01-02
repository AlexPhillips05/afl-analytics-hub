"""Chances of playing the weeks after a team sheet, before its round is played (part 4 of the spec
2027-01-02-fantasy-in-season-projections): the chance-of-playing model as if the named side had already played, which is
the state it will have once the round is over. Pure."""
import numpy as np
import pandas as pd

from fantasy_projection.availability import AvailabilityModel, player_states
from fantasy_projection.injury_effect import apply_table
from fantasy_projection.new_players import with_shares

COLUMNS = ("team", "player_id", "round_number", "game_key", "h", "chance", "sheet_round")
HISTORY = ("game_key", "team", "round_number", "date", "player_id", "season", "is_final", "fantasy_points")


def _later_games(sheet: pd.DataFrame, schedule: pd.DataFrame) -> pd.DataFrame:
    """team, game_key, round_number, sheet_round, h: each club's games in the rounds after its sheet's. h counts every
    club game after the sheet's (1 = the next), a second game in the same round or a postponed one included."""
    sides = pd.concat([schedule[["game_key", "round_number", "date", side]].rename(columns={side: "team"})
                       for side in ("home_team", "away_team")])
    last = sheet.groupby("team").agg(sheet_round=("round_number", "max"), day=("date", "max")).reset_index()
    out = sides.merge(last, on="team")
    out = out[out["date"] > out["day"]].sort_values(["date", "game_key"], kind="stable")
    out = out.assign(h=out.groupby("team").cumcount() + 1)
    return out.loc[out["round_number"] > out["sheet_round"], ["team", "game_key", "round_number", "sheet_round", "h"]]


def _states(model: AvailabilityModel, history: pd.DataFrame, lists: pd.DataFrame, dob: dict, season: int,
            sheet: pd.DataFrame, named: pd.Series) -> pd.DataFrame:
    """player_states() once the sheet's games are played by `named` (no points: they aren't known)."""
    games = sheet[named].assign(season=season, is_final=False, fantasy_points=np.nan)
    after = pd.concat([history[list(HISTORY)], games[list(HISTORY)]], ignore_index=True)
    return player_states(after, lists, dob, season, sheet["date"].max(), model.half_life)


def _check(history: pd.DataFrame, season: int, sheet: pd.DataFrame) -> None:
    """Refuse a sheet or history that would give wrong chances without a sign of it."""
    clubs = sheet.groupby("team")
    if (clubs["game_key"].nunique() > 1).any():
        raise ValueError("a sheet holds one game per club")
    if (clubs["chance"].max() < 1).any():
        raise ValueError("every club's sheet needs a player at chance 1")
    now = history[history["season"] == season]
    if (now["date"] >= now["team"].map(clubs["date"].min())).any():
        raise ValueError("history holds a game on or after its club's sheet")


def chances_after_sheet(model: AvailabilityModel, history: pd.DataFrame, lists: pd.DataFrame, dob: dict, season: int,
                        sheet: pd.DataFrame, schedule: pd.DataFrame, injuries=None, new_players=None,
                        places: int = 23) -> pd.DataFrame:
    """Every listed player's chance of each later home-and-away game of the clubs in `sheet`. A player who might play
    (an extended squad's interchange) gets the mix of the two cases. The injury list still covers the games its
    estimate says, except for a player named in the side.

    `history`: games known before the sheet's round. `sheet`: one game per club, each with at least one player at
    chance 1. ValueError otherwise."""
    if len(sheet):
        _check(history, season, sheet)
    later = _later_games(sheet, schedule) if len(sheet) else pd.DataFrame()
    if later.empty:
        return pd.DataFrame(columns=list(COLUMNS))
    weight = sheet.groupby("player_id")["chance"].max()
    frames, chances = [], []
    for named in (sheet["chance"] > 0, sheet["chance"] >= 1):
        states = _states(model, history, lists, dob, season, sheet, named)
        frame = with_shares(states, new_players).merge(later, on="team")
        frames.append(frame)
        chances.append(model.unfilled(frame))
        if sheet["chance"].isin((0, 1)).all():                          # a final team: one case
            break
    frame, rows = frames[0], ["player_id", "game_key"]
    assert frame[rows].equals(frames[-1][rows])                         # the mix is row by row
    w = frame["player_id"].map(weight).fillna(0.0).to_numpy(float)
    chance = w * chances[0] + (1 - w) * chances[-1]
    # The list's estimate counts club games from now, so the sheet's own game is its first.
    out = frame[["team", "player_id", "round_number", "game_key", "sheet_round"]].assign(
        h=frame["h"] + 1, chance=model.filled(frame, chance, places))
    if injuries is not None:
        reports = injuries.reports[~injuries.reports["player_id"].isin(weight[weight >= 1].index)]
        out = apply_table(out, reports, injuries.table)
    return out[list(COLUMNS)].reset_index(drop=True)
