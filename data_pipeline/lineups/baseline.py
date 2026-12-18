"""The lineup a team's Elo rating has been watching (its baseline) and the lineup delta. Pure.

Baseline = recency-weighted mean of the team's earlier lineup strengths, carried across seasons (Elo carries most of a
rating over too). A team's first game: baseline = its own strength, delta 0.
"""
import numpy as np
import pandas as pd


def _walk(strengths: pd.DataFrame, half_life: float, column: str = "strength") -> tuple[list[float], dict[str, float]]:
    decay = 0.5 ** (1 / half_life)
    total: dict[str, float] = {}
    weight: dict[str, float] = {}
    base = []
    for team, s in zip(strengths["team"], strengths[column]):
        base.append(total[team] / weight[team] if team in weight else s)
        total[team] = decay * total.get(team, 0.0) + s
        weight[team] = decay * weight.get(team, 0.0) + 1.0
    return base, {t: total[t] / weight[t] for t in total}


def team_deltas(strengths: pd.DataFrame, half_life: float) -> pd.DataFrame:
    """`strengths` (chronological) plus baseline and delta = strength − baseline."""
    base, _ = _walk(strengths, half_life)
    out = strengths.assign(baseline=base)
    out["delta"] = out["strength"] - out["baseline"]
    return out


def current_baselines(strengths: pd.DataFrame, half_life: float) -> dict[str, float]:
    """Each team's baseline for its next game (its last game included)."""
    return _walk(strengths, half_life)[1]


def current_sizes(strengths: pd.DataFrame, half_life: float) -> dict[str, float]:
    """Each team's recency-weighted mean lineup slot weight (same walk as the baselines): the size an expected lineup
    must fill to be comparable with the baseline."""
    return _walk(strengths, half_life, "slots")[1]


def lineup_diffs(deltas: pd.DataFrame, history: pd.DataFrame) -> pd.Series:
    """Home delta − away delta per `history` row (match_id, home_team, away_team); 0 when either side has no data."""
    d = deltas.set_index(["match_id", "team"])["delta"].to_dict()
    home = np.array([d.get((m, t), np.nan) for m, t in zip(history["match_id"], history["home_team"])])
    away = np.array([d.get((m, t), np.nan) for m, t in zip(history["match_id"], history["away_team"])])
    return pd.Series(home - away, index=history.index).fillna(0.0)
