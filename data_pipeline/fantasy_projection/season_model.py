"""A second season projection, straight from a player's last seasons, blended with the per-game model's (spec
2026-12-31-fantasy-season-model). Everything is measured against the league's average score per player per game, so its
level is last season's real one and can't drift as the per-game model's can. A ridge on earlier seasons only. Averages
are in normal-length points (2020 scaled up). Pure."""
from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from fantasy.load import quarter_factor
from fantasy_projection.level import players_per_club
from fantasy_projection.low_minutes import low_minutes_games

WEIGHT, FADE_GAMES = 0.4, 2.0       # its share before a player's first game; halved once he has played this many
STAR_WEIGHT, STAR_FROM, STAR_FULL = 0.7, 80.0, 100.0   # ... rising to this between these projected averages
FIRST_TARGET = 2014                 # first season it learns from (the data starts in 2012)
MIN_GAMES = 3                       # over the last two seasons to be projected; in the season to be learned from
RIDGE = 5.0
SEASON_WEIGHTS = (1.0, 0.5, 0.25)   # a game last season, the season before, and the one before that
PRIOR_GAMES, PRIOR = 4.0, -12.0     # shrink: this many games at this many points under the league average
END_GAMES = 8
NEXT_SHARE = 0.5                    # how much of the blend's move the next-game projection takes (spec
                                    # 2026-12-31-fantasy-role-changes, part 3; developer's choice)
NEXT_LIMITS = (0.8, 1.25)


def _pre_season_age(dob, season: int) -> float:
    return 25.0 if dob is None or pd.isna(dob) else (pd.Timestamp(season, 3, 15) - pd.Timestamp(dob)).days / 365.25


@dataclass
class _History:
    club: pd.Series        # season -> points per club per game
    seasons: pd.DataFrame  # (player_id, season) -> every-game average and games, then without low-minutes games

    def league(self, season: int) -> float:
        """The league average expected in `season`: last season's points per club over this season's players."""
        return self.club[season - 1] / players_per_club(season)


def _history(games: pd.DataFrame) -> _History:
    g = games[games["played"].astype(bool)].reset_index(drop=True)
    g = g.assign(low=low_minutes_games(g).to_numpy(bool), points=g["fantasy_points"] / g["season"].map(quarter_factor))
    h = g[~g["is_final"].astype(bool)].sort_values(["date", "game_key"], kind="stable")
    club = h.groupby(["season", "game_key", "team"])["points"].sum().groupby("season").mean()
    h = h.assign(over=h["points"] - h["season"].map({s: v / players_per_club(s) for s, v in club.items()}),
                 ruck=(h["position"] == "RK").astype(float))
    key = ["player_id", "season"]
    end = h.groupby(key).cumcount(ascending=False) < END_GAMES
    full = h[~h["low"]]
    out = h.groupby(key)["over"].agg(every="mean", every_n="size")
    out["average"], out["n"] = full.groupby(key)["over"].mean(), full.groupby(key).size()
    out["end"] = h[end & ~h["low"]].groupby(key)["over"].mean()
    out["tog"], out["ruck"] = full.groupby(key)["time_on_ground"].mean(), h.groupby(key)["ruck"].mean()
    return _History(club, out)


def _rows(history: _History, lists: pd.DataFrame, dob: dict, season: int) -> pd.DataFrame:
    """One row per listed player with MIN_GAMES over the last two seasons: what was known before `season`, and (once
    played) `target`, his average over league(season), with `games`."""
    ids = lists.loc[lists["season"] == season, "player_id"].drop_duplicates()
    r = pd.DataFrame({"player_id": ids.to_numpy()})
    by = {s: history.seasons.xs(s, level="season") for s in history.seasons.index.unique("season")}
    none = history.seasons.iloc[:0].droplevel("season")
    for k in (1, 2, 3):
        past = by.get(season - k, none).reindex(r["player_id"])
        r[f"average{k}"], r[f"n{k}"] = past["average"].to_numpy(), past["n"].fillna(0).to_numpy(float)
        if k == 1:
            r["end"], r["tog"], r["ruck"] = past["end"].to_numpy(), past["tog"].to_numpy(), past["ruck"].to_numpy()
    r["age"] = [_pre_season_age(dob.get(p), season) for p in r["player_id"]]
    now = by.get(season, none).reindex(r["player_id"])
    shift = history.club[season] / players_per_club(season) - history.league(season) if season in by else 0.0
    r["target"], r["games"] = now["every"].to_numpy(float) + shift, now["every_n"].fillna(0).to_numpy(float)
    return r[r["n1"] + r["n2"] >= MIN_GAMES].reset_index(drop=True)


def _design(r: pd.DataFrame) -> np.ndarray:
    weights = [r[f"n{k}"] * w for k, w in zip((1, 2, 3), SEASON_WEIGHTS)]
    points = sum(w * r[f"average{k}"].fillna(0) for k, w in zip((1, 2, 3), weights))
    career = (points + PRIOR_GAMES * PRIOR) / (sum(weights) + PRIOR_GAMES)
    last = (r["n1"] * r["average1"].fillna(0) + PRIOR_GAMES * career) / (r["n1"] + PRIOR_GAMES)
    x = r["age"] - 25
    return np.column_stack([
        career, last, r["end"].fillna(last), np.maximum(career - 15, 0), x.clip(-7, 10), np.maximum(x - 3, 0),
        np.maximum(-x - 1, 0), np.maximum(x - 5, 0), r["n1"] / 22, r["tog"].fillna(75) / 10, r["ruck"].fillna(0),
        np.log1p(r["n1"] + r["n2"] + r["n3"]), r["n1"] == 0]).astype(float)


def season_averages(games: pd.DataFrame, lists: pd.DataFrame, dob: dict, season: int) -> pd.Series:
    """player_id -> projected average for `season`, from the seasons before it only (later games are ignored); empty
    without at least one season to learn from."""
    before = games[games["season"] < season]
    history = _history(before)
    listed = set(lists["season"])
    past = [s for s in range(FIRST_TARGET, season) if s in history.club.index and s - 1 in history.club.index
            and s in listed]
    rows = [_rows(history, lists, dob, s) for s in past]
    train = pd.concat(rows, ignore_index=True) if rows else pd.DataFrame()
    if train.empty or season - 1 not in history.club.index:
        return pd.Series(dtype=float)
    train = train[train["games"] >= MIN_GAMES]
    model = make_pipeline(StandardScaler(), Ridge(RIDGE))
    model.fit(_design(train), train["target"], ridge__sample_weight=np.sqrt(train["games"]))
    now = _rows(history, lists, dob, season)
    if now.empty:
        return pd.Series(dtype=float)
    return pd.Series(model.predict(_design(now)) + history.league(season), index=now["player_id"].to_numpy())


def blend(now, other, games_so_far) -> np.ndarray:
    """`now` (the per-game model's average) moved towards `other` (the season model's; NaN: left alone). The share rises
    with the average the plain WEIGHT blend gives, and fades with the games he has played this season."""
    now, other = np.asarray(now, float), np.asarray(other, float)
    fade = FADE_GAMES / (FADE_GAMES + np.asarray(games_so_far, float))
    plain = now + WEIGHT * fade * (other - now)
    star = np.clip((plain - STAR_FROM) / (STAR_FULL - STAR_FROM), 0, 1)
    out = now + (WEIGHT + (STAR_WEIGHT - WEIGHT) * star) * fade * (other - now)
    return np.where(np.isfinite(other), out, now)


@dataclass(frozen=True)
class SeasonBlend:
    """A player adjustment (for_players, as the age curve): `inner`, then the projected average moved towards the season
    model's (`players["season_model"]`, NaN: left alone), less with every game he plays."""
    inner: object

    def for_players(self, players: pd.DataFrame) -> np.ndarray:
        multiplier = np.asarray(self.inner.for_players(players), float)
        if "season_model" not in players:
            return multiplier
        now = players["proj_avg"].to_numpy(float) * multiplier
        new = np.maximum(blend(now, players["season_model"], players["games_so_far"]), 0)
        return multiplier * np.divide(new, now, out=np.ones_like(now), where=np.isfinite(now) & (now > 0))


def next_game_shift(players: pd.DataFrame, adjust, season: int, share: float = NEXT_SHARE) -> pd.Series:
    """player_id -> points to add to his next-game projection: `share` of what the season model's blend adds to his
    season average. `players`: SeasonInputs.players; `adjust`: calibration.adjustment(). Empty without the blend."""
    if not isinstance(adjust, SeasonBlend):              # the new-player blend wraps it (calibration.adjustment)
        adjust = getattr(adjust, "inner", None)
    if not isinstance(adjust, SeasonBlend) or "season_model" not in players:
        return pd.Series(dtype=float)
    move = np.asarray(adjust.for_players(players), float) - np.asarray(adjust.inner.for_players(players), float)
    points = share * move * players["proj_avg"].to_numpy(float) * quarter_factor(season)
    return pd.Series(points, index=players["player_id"].to_numpy()).dropna()


def next_game_multipliers(expected_score, player_ids, shift: pd.Series) -> np.ndarray:
    """What to scale each projected stat line by so its score moves by the player's shift, within NEXT_LIMITS (1 for a
    player without one)."""
    e = np.asarray(expected_score, float)
    points = pd.Series(np.asarray(player_ids)).map(shift).fillna(0.0).to_numpy(float)
    return np.clip(1 + np.divide(points, e, out=np.zeros_like(e), where=e > 0), *NEXT_LIMITS)
