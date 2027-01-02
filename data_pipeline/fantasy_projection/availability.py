"""Chance of playing: a logistic model of whether a listed player plays his club's home-and-away game h games ahead,
from his recent selection, missed-game streak, experience and age. Pure."""
from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import log_loss
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from fantasy.load import quarter_factor

HALF_LIVES = (4.0, 8.0, 16.0)       # club games for a game's weight in the selection share to halve
DEFAULT_AGE = 25.0
STATE_COLUMNS = ("player_id", "team", "missed", "share", "career_games", "age", "pre", "last_games",
                 "scoring", "club_played", "season_games")
# v2 adds the pre-season terms (spec 4), v3 scoring and finishing last season on the field, v4 scoring's extra weight
# pre-season (both 2026-12-30 spec); a model keeps the terms it was fitted with.
TERMS = ("v1", "v2", "v3", "v4")


def club_games(games: pd.DataFrame) -> pd.DataFrame:
    """One row per club per home-and-away game: team, season, round_number, game_key, date (date order)."""
    ha = games[~games["is_final"].astype(bool)]
    out = ha.drop_duplicates(["game_key", "team"])[["team", "season", "round_number", "game_key", "date"]]
    return out.sort_values(["date", "game_key", "team"], kind="stable").reset_index(drop=True)


def _age(dob, as_of: pd.Timestamp) -> float:
    if dob is None or pd.isna(dob):
        return DEFAULT_AGE
    return (pd.Timestamp(as_of) - pd.Timestamp(dob)).days / 365.25


def player_states(games: pd.DataFrame, lists: pd.DataFrame, dob: dict, season: int, as_of,
                  half_life: float) -> pd.DataFrame:
    """Each listed player's state on `as_of` (games after it ignored): consecutive club games just missed, the
    recency-weighted share of club games played (his last-season club's games, then this season's club's), career
    games and age; `pre` (his club hasn't played this season yet), `club_played` (its games this season so far),
    `last_games` (his games last season), `season_games` (his home-and-away games this season so far, any club) and
    `scoring` (his average per home-and-away game last season and this season so far, any club, in normal-length points;
    NaN with none)."""
    as_of = pd.Timestamp(as_of)
    hist = games[games["date"] <= as_of]
    cg = club_games(hist)
    seq = {key: g["game_key"].tolist() for key, g in cg.groupby(["team", "season"])}
    played = set(zip(hist["game_key"], hist["player_id"]))
    career = hist.groupby("player_id").size()
    last = hist[hist["season"] == season - 1].groupby(["player_id", "team"]).size().rename("n").reset_index()
    prev_club = last.sort_values("n", kind="stable").drop_duplicates("player_id", keep="last").set_index(
        "player_id")["team"]
    ha = hist[~hist["is_final"].astype(bool) & hist["season"].isin((season - 1, season))]
    scoring = (ha["fantasy_points"] / ha["season"].map(quarter_factor)).groupby(ha["player_id"]).mean()
    season_games = ha[ha["season"] == season].groupby("player_id").size()
    rows = []
    for r in lists[lists["season"] == season].drop_duplicates("player_id", keep="last").itertuples(index=False):
        keys = seq.get((prev_club.get(r.player_id, r.team), season - 1), []) + seq.get((r.team, season), [])
        flags = np.array([(k, r.player_id) in played for k in keys], dtype=float)
        if flags.any():
            missed = int(len(flags) - (np.flatnonzero(flags)[-1] + 1))
        else:
            missed = int(len(seq.get((r.team, season), [])))
        weights = 0.5 ** (np.arange(len(flags))[::-1] / half_life)
        share = float((weights * flags).sum() / weights.sum()) if len(flags) else 0.0
        this_season = seq.get((r.team, season), [])
        last_games = int(flags[:len(keys) - len(this_season)].sum()) if len(keys) else 0
        rows.append((r.player_id, r.team, missed, share, int(career.get(r.player_id, 0)),
                     _age(dob.get(r.player_id), as_of), len(this_season) == 0, last_games,
                     float(scoring.get(r.player_id, np.nan)), len(this_season),
                     int(season_games.get(r.player_id, 0))))
    return pd.DataFrame(rows, columns=list(STATE_COLUMNS))


def as_of_points(cg: pd.DataFrame, season: int) -> list[tuple[int, pd.Timestamp]]:
    """(after round, as-of date): pre-season (-1, the day before the first game), then after each round but the last
    (the day before the next round's first game, so a postponed game is still to come)."""
    s = cg[cg["season"] == season]
    first = s.groupby("round_number")["date"].min().sort_index()
    day = pd.Timedelta(days=1)
    points = [(-1, s["date"].min() - day)]
    points += [(int(r), nxt - day) for r, nxt in zip(first.index[:-1], first.iloc[1:])]
    return points


def final_point(cg: pd.DataFrame, season: int) -> tuple[int, pd.Timestamp]:
    """(last home-and-away round, its last game's date): the season as it finished, every game played (no projection
    left: averages and totals are what happened). Not a training point: there is no game ahead to learn from."""
    s = cg[cg["season"] == season]
    return int(s["round_number"].max()), s["date"].max()


def training_frame(games: pd.DataFrame, lists: pd.DataFrame, dob: dict, seasons, half_life: float) -> pd.DataFrame:
    """One row per listed player x as-of point x remaining club game: state, h (1 = next game) and played (0/1)."""
    cg = club_games(games)
    played = set(zip(games["game_key"], games["player_id"]))
    parts = []
    for season in seasons:
        for after_round, as_of in as_of_points(cg, season):
            st = player_states(games, lists, dob, season, as_of, half_life)
            future = cg[(cg["season"] == season) & (cg["date"] > as_of)].copy()
            future["h"] = future.groupby("team").cumcount() + 1
            fr = st.merge(future[["team", "game_key", "h"]], on="team")
            fr["played"] = [int((k, p) in played) for k, p in zip(fr["game_key"], fr["player_id"])]
            parts.append(fr.assign(season=season, as_of_round=after_round))
    return pd.concat(parts, ignore_index=True)


def design(frame: pd.DataFrame, terms: str = "v1") -> np.ndarray:
    """v1: missed-streak buckets, share, experience, age, games ahead. v2 adds pre-season terms (a missed streak at the
    end of last season means less across the off-season, and returns don't build over the first games as they do
    mid-season), no games last season, and share x log h. v3 adds how well he scores, alone and while missing games, and
    (pre-season) finishing last season on the field x his games in it. v4 adds scoring x pre-season, alone and for a
    player who finished on the field."""
    m = frame["missed"].to_numpy()
    log_h = np.log(frame["h"].to_numpy(float))
    age = frame["age"].to_numpy(float) - DEFAULT_AGE
    games = frame["career_games"].to_numpy(float)
    share = frame["share"].to_numpy(float)
    buckets = [m == 1, m == 2, (m >= 3) & (m <= 5), m >= 6]
    v1 = [*buckets, share, np.log1p(games), games == 0, age, age ** 2, log_h, log_h * (m > 0)]
    if terms == "v1":
        return np.column_stack(v1).astype(float)
    pre = frame["pre"].to_numpy(bool)
    none_last = frame["last_games"].to_numpy(float) == 0
    v2 = [pre, *(pre & b for b in buckets), pre * share, pre & (games == 0), none_last, pre & none_last,
          share * log_h, pre * log_h, pre * log_h * (m > 0)]
    out = np.column_stack([*v1, *v2]).astype(float)
    if terms == "v2":
        return out
    # How good he is (points a game around the league's 65; none: 0 and a flag), and finishing last season in the side.
    scoring = frame["scoring"].to_numpy(float)
    level = np.nan_to_num((scoring - 65.0) / 20.0)
    last = frame["last_games"].to_numpy(float)
    finished = pre & (m == 0) & (last > 0)
    v3 = [level, np.isnan(scoring), level * (m > 0), finished * last / 23.0]
    v4 = [level * pre, level * finished] if terms == "v4" else []
    return np.column_stack([out, *v3, *v4]).astype(float)


def fill_places(chance: np.ndarray, club_game: np.ndarray, places) -> np.ndarray:
    """The chances with one log-odds amount added per club game, so each club game's add up to the players a club fields
    (`places`: one number, or one per row). A club game with no more listed players than places is left as it is."""
    chance = np.asarray(chance, float)
    game = np.unique(club_game, return_inverse=True)[1]
    size = np.bincount(game).astype(float)
    want = np.bincount(game, np.broadcast_to(np.asarray(places, float), chance.shape)) / size
    p = np.clip(chance, 1e-9, 1 - 1e-9)
    z, add, short = np.log(p / (1 - p)), np.zeros(len(size)), size > want
    for _ in range(100):                                    # Newton steps, at most 1 at a time
        q = 1 / (1 + np.exp(-(z + add[game])))
        gap = np.where(short, want - np.bincount(game, q), 0.0)
        if np.abs(gap).max() < 1e-6:
            break
        add += np.clip(gap / np.maximum(np.bincount(game, q * (1 - q)), 1e-9), -1, 1)
    return np.where(short[game], q, chance)


@dataclass
class AvailabilityModel:
    half_life: float
    estimator: object
    terms: str = "v1"
    fill: bool = False        # fill_places on every club game (older files: no)

    def chances(self, frame: pd.DataFrame) -> np.ndarray:
        # Models pickled before `terms` existed are v1.
        return self.estimator.predict_proba(design(frame, getattr(self, "terms", "v1")))[:, 1]

    def unfilled(self, frame: pd.DataFrame) -> np.ndarray:
        """chances(), with the new-player step on the rows that have its columns (new_players.with_shares)."""
        p = self.chances(frame)
        if "new_share" in frame:
            from fantasy_projection.new_players import new_player_chance
            p = new_player_chance(p, frame)
        return p

    def filled(self, frame: pd.DataFrame, chance: np.ndarray, places) -> np.ndarray:
        """`chance` filled to `places` per club game when the model does that. `frame` must hold every listed player of
        each club game, from one as-of point."""
        if not getattr(self, "fill", False) or not len(chance):
            return chance
        return fill_places(chance, (frame["team"].astype(str) + "|" + frame["game_key"].astype(str)).to_numpy(), places)

    def club_chances(self, frame: pd.DataFrame, places) -> np.ndarray:
        """unfilled(), then filled()."""
        return self.filled(frame, self.unfilled(frame), places)


def _estimator():
    return make_pipeline(StandardScaler(), LogisticRegression(C=1.0, max_iter=1000))


def fit_availability(games, lists, dob, fit_seasons, val_seasons, terms: str = "v1"
                     ) -> tuple[AvailabilityModel, dict]:
    """Pick the half-life by validation log loss (fit on fit_seasons, score val_seasons), then refit on both."""
    scores = {}
    for hl in HALF_LIVES:
        fit = training_frame(games, lists, dob, fit_seasons, hl)
        val = training_frame(games, lists, dob, val_seasons, hl)
        est = _estimator().fit(design(fit, terms), fit["played"])
        scores[hl] = float(log_loss(val["played"], est.predict_proba(design(val, terms))[:, 1], labels=[0, 1]))
    best = min(scores, key=scores.get)
    every = training_frame(games, lists, dob, [*fit_seasons, *val_seasons], best)
    model = AvailabilityModel(best, _estimator().fit(design(every, terms), every["played"]), terms)
    return model, {"half_life": best, "terms": terms, "val_log_loss": scores, "rows": len(every),
                   "base_rate": float(every["played"].mean())}


def _row_loss(y: np.ndarray, p: np.ndarray) -> np.ndarray:
    p = np.clip(p, 1e-12, 1 - 1e-12)
    return -(y * np.log(p) + (1 - y) * np.log(1 - p))


def compare_terms(games, lists, dob, fit_seasons, val_seasons, half_life: float) -> dict:
    """The spec 4 gate: v1 and v2 fitted on fit_seasons and scored row by row on val_seasons (pre-season rows, as-of
    -1, and all rows): mean log loss, the paired difference (v2 - v1) and its standard error; plus pre-season first-game
    calibration by missed-streak bucket."""
    fit = training_frame(games, lists, dob, fit_seasons, half_life)
    val = training_frame(games, lists, dob, val_seasons, half_life)
    y = val["played"].to_numpy(float)
    preds = {t: _estimator().fit(design(fit, t), fit["played"]).predict_proba(design(val, t))[:, 1]
             for t in ("v1", "v2")}
    loss = {t: _row_loss(y, p) for t, p in preds.items()}
    out = {}
    for name, mask in (("pre_season", (val["as_of_round"] == -1).to_numpy()), ("all", np.ones(len(val), bool))):
        diff = loss["v2"][mask] - loss["v1"][mask]
        out[name] = {"rows": int(mask.sum()), "v1": float(loss["v1"][mask].mean()),
                     "v2": float(loss["v2"][mask].mean()), "diff": float(diff.mean()),
                     "se": float(diff.std(ddof=1) / np.sqrt(mask.sum()))}
    first = (val["as_of_round"] == -1) & (val["h"] == 1)
    bucket = pd.cut(val.loc[first, "missed"], [-1, 0, 1, 2, 5, 10, 1000], labels=["0", "1", "2", "3-5", "6-10", "11+"])
    table = pd.DataFrame({"bucket": bucket, "actual": y[first.to_numpy()], "v1": preds["v1"][first.to_numpy()],
                          "v2": preds["v2"][first.to_numpy()]})
    out["first_game"] = table.groupby("bucket", observed=True).agg(
        rows=("actual", "size"), actual=("actual", "mean"), v1=("v1", "mean"), v2=("v2", "mean")).round(3).reset_index(
        ).to_dict("records")
    return out


GATE_CELLS = ((20, 99, 80, 95), (20, 99, 95, 999), (8, 19, 80, 95), (8, 19, 95, 999))  # games lo-hi, average lo-hi
MIN_CELL_PLAYERS, CELL_TOLERANCE, GAMES_TOLERANCE = 50, 0.05, 0.007


def _clustered(diff: np.ndarray, players) -> dict:
    sums = pd.Series(diff - diff.mean()).groupby(np.asarray(players)).sum().to_numpy()
    g = len(sums)
    return {"rows": len(diff), "diff": float(diff.mean()),
            "se": float(np.sqrt((sums ** 2).sum() * g / max(g - 1, 1)) / len(diff))}


def gate_terms(rows: pd.DataFrame, old: np.ndarray, new: np.ndarray) -> dict:
    """The 2026-12-30 spec's pass marks (second version): pre-season log loss better by 2 SE (clustered by player), all rows no
    more than 1 SE worse, pre-season first-game chances of good players who finished last season on the field within 5
    points (cells with 50+ players), pre-season expected games within 0.7% of the real number, and each player's
    pre-season expected games missing by no more than 1 SE more than now."""
    y = rows["played"].to_numpy(float)
    diff, players = _row_loss(y, new) - _row_loss(y, old), rows["player_id"].to_numpy()
    pre = (rows["as_of_round"] == -1).to_numpy()
    first = pre & (rows["h"] == 1).to_numpy() & (rows["missed"] == 0).to_numpy()
    games, avg = rows["last_games"].to_numpy(float), rows["last_avg"].to_numpy(float)
    cells = []
    for g0, g1, a0, a1 in GATE_CELLS:
        c = first & (games >= g0) & (games <= g1) & (avg >= a0) & (avg < a1)
        n = int(pd.Series(players[c]).nunique())
        cells.append({"games": [g0, g1], "average": [a0, a1], "players": n,
                      "actual": float(y[c].mean()) if n else None, "old": float(old[c].mean()) if n else None,
                      "new": float(new[c].mean()) if n else None, "scored": n >= MIN_CELL_PLAYERS})
    out = {"pre_season": _clustered(diff[pre], players[pre]), "all": _clustered(diff, players), "cells": cells,
           "games": {"expected": float(new[pre].sum()), "actual": float(y[pre].sum())}}
    each = (rows.loc[pre, ["season", "player_id", "played"]].assign(old=old[pre], new=new[pre])
            .groupby(["season", "player_id"]).sum().reset_index())
    miss = {c: (each[c] - each["played"]).abs() for c in ("old", "new")}
    out["per_player"] = {**_clustered((miss["new"] - miss["old"]).to_numpy(), each["player_id"]),
                         "old_miss": float(miss["old"].mean()), "new_miss": float(miss["new"].mean())}
    out["checks"] = {
        "per_player": bool(out["per_player"]["diff"] <= out["per_player"]["se"]),
        "pre_season": bool(out["pre_season"]["diff"] < -2 * out["pre_season"]["se"]),
        "all": bool(out["all"]["diff"] <= out["all"]["se"]),
        "cells": all(abs(c["new"] - c["actual"]) <= CELL_TOLERANCE for c in cells if c["scored"]),
        "games": abs(out["games"]["expected"] / out["games"]["actual"] - 1) <= GAMES_TOLERANCE}
    out["passed"] = all(out["checks"].values())
    return out


def chances_for(model: AvailabilityModel, states: pd.DataFrame, team_games: pd.DataFrame,
                injuries=None, places: int = 23) -> pd.DataFrame:
    """Chance of playing each of his club's remaining games (team_games: team, game_key, h). `states`: every listed
    player of those clubs; `places`: players a club fields. `injuries`
    (injury_effect.InjuryInput): a player on the injury list has the games his estimate covers set from the table."""
    from fantasy_projection.injury_effect import apply_table
    fr = states.merge(team_games, on="team")
    chance = model.club_chances(fr, places) if len(fr) else np.array([])
    out = fr[["player_id", "game_key", "h"]].assign(chance=chance)
    if injuries is None:
        return out.assign(injury_bucket=None)
    return apply_table(out, injuries.reports, injuries.table)
