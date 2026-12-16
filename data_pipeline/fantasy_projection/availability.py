"""Chance of playing: a logistic model of whether a listed player plays his club's home-and-away game h games ahead,
from his recent selection, missed-game streak, experience and age. Pure."""
from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import log_loss
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

HALF_LIVES = (4.0, 8.0, 16.0)       # club games for a game's weight in the selection share to halve
DEFAULT_AGE = 25.0
STATE_COLUMNS = ("player_id", "team", "missed", "share", "career_games", "age", "pre", "last_games")
TERMS = ("v1", "v2")     # v2 adds the pre-season terms (spec 4); a model keeps the terms it was fitted with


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
    games and age; `pre` (his club hasn't played this season yet) and `last_games` (his games last season)."""
    as_of = pd.Timestamp(as_of)
    hist = games[games["date"] <= as_of]
    cg = club_games(hist)
    seq = {key: g["game_key"].tolist() for key, g in cg.groupby(["team", "season"])}
    played = set(zip(hist["game_key"], hist["player_id"]))
    career = hist.groupby("player_id").size()
    last = hist[hist["season"] == season - 1].groupby(["player_id", "team"]).size().rename("n").reset_index()
    prev_club = last.sort_values("n", kind="stable").drop_duplicates("player_id", keep="last").set_index(
        "player_id")["team"]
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
                     _age(dob.get(r.player_id), as_of), len(this_season) == 0, last_games))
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
    mid-season), no games last season, and share x log h."""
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
    return np.column_stack([*v1, *v2]).astype(float)


@dataclass
class AvailabilityModel:
    half_life: float
    estimator: object
    terms: str = "v1"

    def chances(self, frame: pd.DataFrame) -> np.ndarray:
        # Models pickled before `terms` existed are v1.
        return self.estimator.predict_proba(design(frame, getattr(self, "terms", "v1")))[:, 1]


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
    preds = {t: _estimator().fit(design(fit, t), fit["played"]).predict_proba(design(val, t))[:, 1] for t in TERMS}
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


def chances_for(model: AvailabilityModel, states: pd.DataFrame, team_games: pd.DataFrame,
                injuries=None) -> pd.DataFrame:
    """Chance of playing each of his club's remaining games (team_games: team, game_key, h). `injuries`
    (injury_effect.InjuryInput): a player on the injury list has the games his estimate covers set from the table."""
    from fantasy_projection.injury_effect import apply_table
    fr = states.merge(team_games, on="team")
    chance = model.chances(fr) if len(fr) else np.array([])
    out = fr[["player_id", "game_key", "h"]].assign(chance=chance)
    if injuries is None:
        return out.assign(injury_bucket=None)
    return apply_table(out, injuries.reports, injuries.table)
