"""Between-season correction: moves a player's pre-season projection towards what his full season averages say, in
place of the age curve for players with MIN_GAMES+ home-and-away games last season (everyone else keeps the curve).
In normal-length points (a 2020 score / 0.8), with P the unadjusted projected rest-of-season average, L last season's
average and E the mean of the two seasons before (L when neither has MIN_GAMES):

    c = b . TERMS                                   (design(), the last term only when the fit kept it)
    fade = 1 / (1 + games this season / G)
    multiplier = ((1 - fade) P curve(age) + fade (P + c)) / P, limited to LIMITS

Fitted on the season replay's out-of-sample rows (fantasy_projection.replay.rest_frame). Pure."""
from dataclasses import dataclass

import numpy as np
import pandas as pd

from fantasy.evaluate import MIN_Z
from fantasy.load import quarter_factor
from fantasy_projection.aging import CENTRE_AGE, IDENTITY, AgeCurve

MIN_GAMES = 10
LEVEL = 80.0
YOUNG, OLD, ELITE = 24.0, 28.0, 95.0
LIMITS = (0.75, 1.33)
ELITE_MIN_PLAYERS = 10          # with only a few players the clustered SE of the elite term is far too small
TERMS = ("const", "last_gap", "earlier_gap", "earlier_gap_young", "level", "young", "old", "young_one_season")
ELITE_TERM = "old_elite"
PLAYER_COLUMNS = ("last_games", "last_avg", "earlier_avg", "one_season")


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


def design(frame: pd.DataFrame, elite: bool) -> np.ndarray:
    """(rows, terms): the correction's inputs, before the fade."""
    age, last = _age(frame), frame["last_avg"].to_numpy(float)
    gap = frame["earlier_avg"].to_numpy(float) - last
    young, old = np.maximum(0.0, YOUNG - age), np.maximum(0.0, age - OLD)
    cols = [np.ones(len(frame)), last - frame["proj_avg"].to_numpy(float), gap, gap * (age < YOUNG), last - LEVEL,
            young, old, young * frame["one_season"].to_numpy(bool)]
    if elite:
        cols.append(old * (last >= ELITE))
    return np.column_stack(cols)


def fade(games_so_far, fade_games: float) -> np.ndarray:
    return 1.0 / (1.0 + np.asarray(games_so_far, float) / fade_games)


@dataclass(frozen=True)
class BetweenSeason:
    b: tuple[float, ...]          # one per TERMS, plus ELITE_TERM when kept
    fade_games: float
    curve: AgeCurve = IDENTITY

    @property
    def elite(self) -> bool:
        return len(self.b) > len(TERMS)

    def correction(self, frame: pd.DataFrame) -> np.ndarray:
        """Points added to P before the season starts (NaN inputs give NaN)."""
        return design(frame, self.elite) @ np.asarray(self.b, float)

    def for_players(self, players: pd.DataFrame) -> np.ndarray:
        mult = self.curve.for_players(players)
        ok = eligible(players)
        if ok.any():
            p = players[ok]
            f = fade(p["games_so_far"], self.fade_games)
            raw = (1.0 - f) * mult[ok] + f * (1.0 + self.correction(p) / p["proj_avg"].to_numpy(float))
            mult[ok] = np.clip(raw, *LIMITS)
        return mult


FADE_GRID = (3.0, 6.0, 12.0)
LATE_ROUND = 7        # gate: rows from this after-round on must be no worse than the age curve (within 1 SE)
TOP_N = 20


def _target(frame: pd.DataFrame, fade_games: float, curve: AgeCurve):
    """(eligible rows, residual in normal-length points after the faded age curve, fade, weights)."""
    fr = frame[eligible(frame) & (frame["actual"] > 0).to_numpy()]
    f, p = fade(fr["games_so_far"], fade_games), fr["proj_avg"].to_numpy(float)
    actual = fr["actual"].to_numpy(float) / fr["season"].map(quarter_factor).to_numpy(float)
    return fr, actual - ((1.0 - f) * p * curve.for_players(fr) + f * p), f, fr["rest_games"].to_numpy(float)


def _least_squares(x: np.ndarray, y: np.ndarray, w: np.ndarray, players) -> tuple[np.ndarray, np.ndarray]:
    """Weighted least squares; standard errors clustered by player."""
    inv = np.linalg.pinv(x.T @ (x * w[:, None]))
    b = inv @ (x.T @ (w * y))
    score = pd.DataFrame(x * (w * (y - x @ b))[:, None]).groupby(np.asarray(players)).sum().to_numpy()
    g = len(score)
    cov = inv @ (score.T @ score) @ inv * (g / (g - 1) if g > 1 else 1.0)
    return b, np.sqrt(np.diag(cov))


def fit_between(frame: pd.DataFrame, fade_games: float, elite: bool, curve: AgeCurve
                ) -> tuple[BetweenSeason, np.ndarray]:
    """The correction on `frame` and its coefficients' standard errors. The constant is then set so the weighted mean
    pre-season projection equals the age curve's: players are re-ordered, the overall level isn't moved."""
    fr, y, f, w = _target(frame, fade_games, curve)
    x = design(fr, elite)
    b, se = _least_squares(x * f[:, None], y, w, fr["player_id"])
    pre = (fr["after_round"] < 0).to_numpy()
    if pre.any():
        curve_shift = fr["proj_avg"].to_numpy(float) * (curve.for_players(fr) - 1.0)
        b[0] += np.average((curve_shift - x @ b)[pre], weights=w[pre])
    return BetweenSeason(tuple(float(v) for v in b), float(fade_games), curve), se


def _held_out_error(frame: pd.DataFrame, fade_games: float, elite: bool, curve: AgeCurve) -> float:
    """Leave-one-season-out weighted squared error, each held-out season's own level removed."""
    total = 0.0
    for season in sorted(frame["season"].unique()):
        model, _ = fit_between(frame[frame["season"] != season], fade_games, elite, curve)
        fr, y, f, w = _target(frame[frame["season"] == season], fade_games, curve)
        if len(fr) == 0:
            continue
        resid = y - f * model.correction(fr)
        total += float((w * (resid - np.average(resid, weights=w)) ** 2).sum())
    return total


def choose_between(frame: pd.DataFrame, curve: AgeCurve) -> tuple[BetweenSeason, dict]:
    """The fade by leave-one-season-out error; the elite-veteran term only if it also lowers that error, its
    coefficient is at least MIN_Z standard errors from 0 and at least ELITE_MIN_PLAYERS players in the fit rows carry
    it. Fitted on every season of `frame`."""
    grid = {(g, e): _held_out_error(frame, g, e, curve) for g in FADE_GRID for e in (False, True)}
    g = min(FADE_GRID, key=lambda v: grid[(v, False)])
    with_elite, se = fit_between(frame, g, True, curve)
    coef, coef_se = with_elite.b[-1], float(se[-1])
    fr = _target(frame, g, curve)[0]
    players = int(fr.loc[(fr["last_avg"] >= ELITE) & (_age(fr) > OLD), "player_id"].nunique())
    keep = bool(grid[(g, True)] < grid[(g, False)] and coef_se > 0 and abs(coef) >= MIN_Z * coef_se
                and players >= ELITE_MIN_PLAYERS)
    model, errors = fit_between(frame, g, keep, curve)
    names = TERMS + ((ELITE_TERM,) if keep else ())
    return model, {"grid": {f"{k[0]}/{'elite' if k[1] else 'plain'}": v for k, v in grid.items()}, "fade_games": g,
                   "elite": {"coefficient": coef, "se": coef_se, "players": players, "kept": keep},
                   # the constant is reset after the fit, so the least-squares SE isn't its own
                   "coefficients": {n: {"b": b, "se": None if n == "const" else float(s)}
                                    for n, b, s in zip(names, model.b, errors)}}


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


def gate_between(model: BetweenSeason, frame: pd.DataFrame) -> tuple[bool, dict]:
    """On `frame` (the gate seasons), against the model's own age curve: better by MIN_Z SE to round 6, no worse than
    1 SE after, and each season's pre-season top TOP_N no more over-projected (within 1 SE)."""
    base = frame["projected"].to_numpy(float) * model.curve.for_players(frame)
    cand = frame["projected"].to_numpy(float) * model.for_players(frame)
    ok, early = eligible(frame), (frame["after_round"] < LATE_ROUND).to_numpy()
    actual, players = frame["actual"].to_numpy(float), frame["player_id"].to_numpy()

    def diff(rows):
        if rows.sum() < 2:
            return {"rows": int(rows.sum()), "diff": 0.0, "se": 0.0}
        d, se = clustered_diff(cand[rows], base[rows], actual[rows], players[rows])
        return {"rows": int(rows.sum()), "diff": d, "se": se}

    e, l = diff(ok & early), diff(ok & ~early)
    seasons = []
    for season in sorted(frame["season"].unique()):
        rows = ((frame["season"] == season) & (frame["after_round"] < 0)).to_numpy()
        if rows.any():
            seasons.append({"season": int(season), "curve": _top_over(frame[rows], base[rows]),
                            "between": _top_over(frame[rows], cand[rows])})
    extra = np.array([s["between"] - s["curve"] for s in seasons])
    top = {"seasons": seasons, "diff": float(extra.mean()) if len(extra) else 0.0,
           "se": float(extra.std(ddof=1) / np.sqrt(len(extra))) if len(extra) > 1 else 0.0}
    checks = {"early": bool(e["diff"] < -MIN_Z * e["se"]), "late": bool(l["diff"] <= l["se"]),
              "top": bool(top["diff"] <= top["se"])}
    return all(checks.values()), {"early": e, "late": l, "top": top, "checks": checks}


def breakdown(model: BetweenSeason, frame: pd.DataFrame) -> dict:
    """Eligible pre-season rows by group: bias (actual minus projected) and MAE, age curve against the correction."""
    fr = frame[eligible(frame) & (frame["after_round"] < 0).to_numpy()]
    actual, projected = fr["actual"].to_numpy(float), fr["projected"].to_numpy(float)
    curve, new = actual - projected * model.curve.for_players(fr), actual - projected * model.for_players(fr)
    age, last = _age(fr), fr["last_avg"].to_numpy(float)
    jump = last - fr["earlier_avg"].to_numpy(float) > 8
    one = fr["one_season"].to_numpy(bool)
    groups = {"all": age > 0, "under 22": age < 22, "22-23": (age >= 22) & (age < 24),
              "24-27": (age >= 24) & (age < 28),
              "28-29": (age >= 28) & (age < 30), "30+": age >= 30, "one season, under 24": one & (age < 24),
              "breakout, under 24": jump & (age < 24), "breakout, 24+": jump & (age >= 24),
              "elite, 30+": (age >= 30) & (last >= ELITE)}
    return {name: {"rows": int(m.sum()), "bias_curve": float(curve[m].mean()), "bias": float(new[m].mean()),
                   "mae_curve": float(np.abs(curve[m]).mean()), "mae": float(np.abs(new[m]).mean())}
            for name, m in groups.items() if m.any()}
