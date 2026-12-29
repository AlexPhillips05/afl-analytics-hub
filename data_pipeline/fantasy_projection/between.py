"""Between-season correction: moves a player's projection towards what his full season averages say, on top of the age
curve, for players with MIN_GAMES+ home-and-away games last season (everyone else keeps the curve alone). In
normal-length points (a 2020 score / 0.8), with P the projected rest-of-season average before the curve, L last season's
average and E the mean of the two seasons before (L when neither has MIN_GAMES):

    projection = curve(age) x (P + fade x c),   fade = 1 / (1 + games this season / FADE_GAMES)
    c = const + the columns of the PARTS in use,   1 + fade x c / P limited to LIMITS

Each part is tested on its own, in order, walking forward: a season is scored with the curve and coefficients fitted on
earlier seasons only (choose_parts). Fitted on replay rows (fantasy_projection.replay.rest_frame). Pure."""
from dataclasses import dataclass

import numpy as np
import pandas as pd

from fantasy.evaluate import MIN_Z
from fantasy.load import quarter_factor
from fantasy_projection.aging import CENTRE_AGE, IDENTITY, AgeCurve, fit_age_curve

MIN_GAMES = 10
FADE_GAMES = 12.0
YOUNG = 24.0
LIMITS = (0.75, 1.33)
PARTS = {"last": ("last_gap",), "earlier": ("earlier_gap",), "youth": ("young", "young_one_season")}   # test order
PLAYER_COLUMNS = ("last_games", "last_avg", "earlier_avg", "one_season")

TEST_SEASONS = tuple(range(2018, 2027))
SPLIT_SEASON = 2022       # a part must help both before this season and from it on
LATE_ROUND = 7            # rows from this after-round on must be no worse (within 1 SE)
TOP_N = 20


def season_features(history: pd.DataFrame, season: int) -> pd.DataFrame:
    """player_id + PLAYER_COLUMNS from the played home-and-away games of the three seasons before `season`; one row
    per player with a game last season."""
    h = history[history["played"].astype(bool) & ~history["is_final"].astype(bool)
                & history["season"].between(season - 3, season - 1)]
    points = h["fantasy_points"].astype(float) / h["season"].map(quarter_factor).astype(float)
    by = points.groupby([h["player_id"], h["season"]]).agg(["mean", "size"]).reset_index()
    last = by[by["season"] == season - 1].set_index("player_id")
    earlier = by[(by["season"] < season - 1) & (by["size"] >= MIN_GAMES)].groupby("player_id")["mean"].mean()
    e = earlier.reindex(last.index)
    return pd.DataFrame({"player_id": last.index, "last_games": last["size"].to_numpy(int),
                         "last_avg": last["mean"].to_numpy(float),
                         "earlier_avg": e.fillna(last["mean"]).to_numpy(float), "one_season": e.isna().to_numpy()})


def add_season_features(players: pd.DataFrame, history: pd.DataFrame, season: int) -> pd.DataFrame:
    """players (one row per player_id) with PLAYER_COLUMNS; a player with no game last season gets 0 games."""
    out = players.merge(season_features(history, season), on="player_id", how="left")
    out["last_games"] = out["last_games"].fillna(0).astype(int)
    out["one_season"] = out["one_season"].eq(True)
    return out


def eligible(frame: pd.DataFrame) -> np.ndarray:
    """Rows the correction applies to: MIN_GAMES last season and a projection to correct."""
    return ((frame["last_games"] >= MIN_GAMES) & (frame["proj_avg"] > 0)).to_numpy(bool)


def _age(frame: pd.DataFrame) -> np.ndarray:
    return frame["age"].fillna(CENTRE_AGE).to_numpy(float)


def design(frame: pd.DataFrame, parts) -> np.ndarray:
    """(rows, columns): the parts' inputs in points, before the fade and without the constant."""
    last, young = frame["last_avg"].to_numpy(float), np.maximum(0.0, YOUNG - _age(frame))
    columns = {"last_gap": last - frame["proj_avg"].to_numpy(float),
               "earlier_gap": frame["earlier_avg"].to_numpy(float) - last,
               "young": young, "young_one_season": young * frame["one_season"].to_numpy(bool)}
    names = [c for part in parts for c in PARTS[part]]
    return np.column_stack([columns[c] for c in names]) if names else np.zeros((len(frame), 0))


def fade(games_so_far) -> np.ndarray:
    return 1.0 / (1.0 + np.asarray(games_so_far, float) / FADE_GAMES)


@dataclass(frozen=True)
class BetweenSeason:
    parts: tuple[str, ...]
    const: float
    b: tuple[float, ...]          # one per column of the parts, in order
    curve: AgeCurve = IDENTITY

    def correction(self, frame: pd.DataFrame) -> np.ndarray:
        """c: points added to P before the season starts (NaN inputs give NaN)."""
        return self.const + design(frame, self.parts) @ np.asarray(self.b, float)

    def for_players(self, players: pd.DataFrame) -> np.ndarray:
        mult = self.curve.for_players(players)
        ok = eligible(players)
        if self.parts and ok.any():
            p = players[ok]
            move = fade(p["games_so_far"]) * self.correction(p) / p["proj_avg"].to_numpy(float)
            mult[ok] = mult[ok] * np.clip(1.0 + move, *LIMITS)
        return mult


def _least_squares(x: np.ndarray, y: np.ndarray, w: np.ndarray, players) -> tuple[np.ndarray, np.ndarray]:
    """Weighted least squares; standard errors clustered by player."""
    inv = np.linalg.pinv(x.T @ (x * w[:, None]))
    b = inv @ (x.T @ (w * y))
    score = pd.DataFrame(x * (w * (y - x @ b))[:, None]).groupby(np.asarray(players)).sum().to_numpy()
    g = len(score)
    cov = inv @ (score.T @ score) @ inv * (g / (g - 1) if g > 1 else 1.0)
    return b, np.sqrt(np.diag(cov))


def fit_between(frame: pd.DataFrame, parts, curve: AgeCurve) -> tuple[BetweenSeason, np.ndarray]:
    """The parts' coefficients on `frame`, given the age curve, and their standard errors. The constant is then set so
    these players' weighted mean pre-season projection stays where the curve puts it: they are re-ordered, not
    lifted."""
    parts = tuple(parts)
    fr = frame[eligible(frame) & (frame["actual"] > 0).to_numpy()]
    if not parts:
        return BetweenSeason((), 0.0, (), curve), np.zeros(0)
    m, w = curve.for_players(fr), fr["rest_games"].to_numpy(float)
    x = design(fr, parts)
    actual = fr["actual"].to_numpy(float) / fr["season"].map(quarter_factor).to_numpy(float)
    scale = (m * fade(fr["games_so_far"]))[:, None]
    b, se = _least_squares(np.column_stack([np.ones(len(fr)), x]) * scale,
                           actual - m * fr["proj_avg"].to_numpy(float), w, fr["player_id"])
    pre = (fr["after_round"] < 0).to_numpy()
    const = -np.average((x @ b[1:])[pre], weights=(w * m)[pre]) if pre.any() else b[0]
    return BetweenSeason(parts, float(const), tuple(float(v) for v in b[1:]), curve), se[1:]


def walk_forward(frame: pd.DataFrame, parts, seasons=TEST_SEASONS) -> tuple[pd.Series, list[dict]]:
    """(projections of `frame`'s rows in `seasons`, each season's fit): a season's age curve and coefficients come
    from the seasons before it only."""
    out, fits = [], []
    for season in seasons:
        train, test = frame[frame["season"] < season], frame[frame["season"] == season]
        curve = fit_age_curve(train["age"], train["projected"], train["actual"], train["rest_games"])
        model, se = fit_between(train, parts, curve)
        out.append(pd.Series(test["projected"].to_numpy(float) * model.for_players(test), index=test.index))
        fits.append({"season": int(season), "trained_on": sorted(int(s) for s in train["season"].unique()),
                     "curve": [curve.b1, curve.b2], "const": model.const, "b": list(model.b), "se": se.tolist()})
    return pd.concat(out), fits


def clustered_diff(candidate, baseline, actual, players) -> tuple[float, float]:
    """Mean of |candidate error| - |baseline error| (negative = candidate better), standard error clustered by
    player."""
    c, b, a = (np.asarray(v, float) for v in (candidate, baseline, actual))
    d = np.abs(c - a) - np.abs(b - a)
    sums = pd.Series(d - d.mean()).groupby(np.asarray(players)).sum().to_numpy()
    g = len(sums)
    return float(d.mean()), float(np.sqrt((sums ** 2).sum() * g / max(g - 1, 1)) / len(d))


def _top_over(frame: pd.DataFrame, projection: np.ndarray) -> float:
    top = np.argsort(-projection, kind="stable")[:TOP_N]
    return float((projection[top] - frame["actual"].to_numpy(float)[top]).mean())


def gate_part(frame: pd.DataFrame, base, cand) -> tuple[bool, dict]:
    """The four pass marks for `cand` against `base` (projections of `frame`'s rows): pre-season to round 6 better by
    MIN_Z SE; round 7 on no worse than 1 SE; the pre-season top TOP_N no more over-projected (1 SE over seasons);
    pre-season to round 6 better both before SPLIT_SEASON and from it on."""
    base, cand = np.asarray(base, float), np.asarray(cand, float)
    ok, early = eligible(frame), (frame["after_round"] < LATE_ROUND).to_numpy()
    old = (frame["season"] < SPLIT_SEASON).to_numpy()
    actual, players = frame["actual"].to_numpy(float), frame["player_id"].to_numpy()

    def diff(rows):
        if rows.sum() < 2:
            raise ValueError("A pass mark has no rows to score")
        d, se = clustered_diff(cand[rows], base[rows], actual[rows], players[rows])
        return {"rows": int(rows.sum()), "diff": d, "se": se}

    out = {"early": diff(ok & early), "late": diff(ok & ~early), "early_before": diff(ok & early & old),
           "early_after": diff(ok & early & ~old)}
    seasons = []
    for season in sorted(frame["season"].unique()):
        rows = ((frame["season"] == season) & (frame["after_round"] < 0)).to_numpy()
        seasons.append({"season": int(season), "base": _top_over(frame[rows], base[rows]),
                        "candidate": _top_over(frame[rows], cand[rows])})
    extra = np.array([s["candidate"] - s["base"] for s in seasons])
    out["top"] = {"seasons": seasons, "diff": float(extra.mean()),
                  "se": float(extra.std(ddof=1) / np.sqrt(len(extra)))}
    out["checks"] = {"early": bool(out["early"]["diff"] < -MIN_Z * out["early"]["se"]),
                     "late": bool(out["late"]["diff"] <= out["late"]["se"]),
                     "top": bool(out["top"]["diff"] <= out["top"]["se"]),
                     "both_halves": bool(out["early_before"]["diff"] < 0 and out["early_after"]["diff"] < 0)}
    return all(out["checks"].values()), out


def choose_parts(frame: pd.DataFrame, seasons=TEST_SEASONS) -> tuple[tuple[str, ...], list[dict]]:
    """(parts kept, one result per part): each part in turn against the parts kept so far."""
    test = frame[frame["season"].isin(seasons)]
    base = curve = walk_forward(frame, (), seasons)[0].loc[test.index]
    kept, results = (), []
    for part in PARTS:
        projection, fits = walk_forward(frame, (*kept, part), seasons)
        cand = projection.loc[test.index]
        passed, marks = gate_part(test, base, cand)
        results.append({"part": part, "with": list(kept), "kept": passed, "marks": marks, "fits": fits,
                        "groups": breakdown(test, curve, cand)})
        if passed:
            kept, base = (*kept, part), cand
    return kept, results


def breakdown(frame: pd.DataFrame, curve, cand) -> dict:
    """Eligible pre-season rows by group, for information: bias (actual minus projected) and MAE with the age curve
    alone and with `cand`."""
    pre = eligible(frame) & (frame["after_round"] < 0).to_numpy()
    fr = frame[pre]
    actual = fr["actual"].to_numpy(float)
    a, b = actual - np.asarray(curve, float)[pre], actual - np.asarray(cand, float)[pre]
    age, last = _age(fr), fr["last_avg"].to_numpy(float)
    jump, one = last - fr["earlier_avg"].to_numpy(float) > 8, fr["one_season"].to_numpy(bool)
    groups = {"all": age > 0, "under 22": age < 22, "22-23": (age >= 22) & (age < 24),
              "24-27": (age >= 24) & (age < 28), "28-29": (age >= 28) & (age < 30), "30+": age >= 30,
              "one season, under 24": one & (age < 24), "breakout, under 24": jump & (age < 24),
              "breakout, 24+": jump & (age >= 24), "30+, averaged 90+": (age >= 30) & (last >= 90)}
    return {name: {"rows": int(m.sum()), "bias_curve": float(a[m].mean()), "bias": float(b[m].mean()),
                   "mae_curve": float(np.abs(a[m]).mean()), "mae": float(np.abs(b[m]).mean())}
            for name, m in groups.items() if m.any()}
