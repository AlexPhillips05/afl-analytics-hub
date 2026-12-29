"""Teammates in and out: a player's recent share of his team's hitouts and clearances, rescaled by who is named this
time. With s his share from earlier games and w how much each named teammate counts (named_weights):

    supply = the team's sum of w x s,   adj = min(1, s / max(supply, SUPPLY_FLOOR)),   gain = adj - s

A main ruck out leaves supply short of 1, so the others' adj rises; one coming back does the opposite. A row with no
weight is neutral (supply 1, adj = s). The columns come in PARTS, each used by a model only if its settings list it.
Pure."""
import numpy as np
import pandas as pd

from fantasy.load import position_group

SUPPLY_FLOOR = 0.25
FORM_EPS, FORM_LIMIT = 0.02, 1.5      # recent hitout form moves with ln((adj + EPS) / (s + EPS)), within +-LIMIT
RUCK_SHARE = 0.25                     # a ruckman: at least this recent share of his team's hitouts
INTERCHANGE = 5                       # players a final team has on the bench
PARTS = {"ruck": ("ho_supply", "ho_adj", "ho_gain", "ho_form_short", "ho_form_long"),
         "clearance": ("cl_share",),
         "midfield": ("cl_supply", "cl_adj", "cl_gain")}
NEEDS = {"midfield": "clearance"}     # a part tested only once the other is in


def part_columns(parts) -> list[str]:
    return [c for part in parts for c in PARTS[part]]


def ruckman_rows(features: pd.DataFrame) -> np.ndarray:
    """Which rows are ruckmen in a team whose named players are known (played games, team sheets, the expected 23):
    the rows a model's ruck set projects (fantasy/artifact.py)."""
    return ((features["hitout_share"] >= RUCK_SHARE) & (features["weights_known"] == 1)).to_numpy()


def named_weights(positions: pd.Series, final: bool) -> pd.Series:
    """One team sheet's weights: 1 a player, 0 an emergency; in an extended squad (not final) the interchange names
    share INTERCHANGE places."""
    group = positions.map(position_group)
    weight = pd.Series(1.0, index=positions.index).where(group != "emergency", 0.0)
    bench = group == "bench"
    if not final and bench.any():
        weight[bench] = min(1.0, INTERCHANGE / int(bench.sum()))
    return weight


def _row_weights(g: pd.DataFrame) -> pd.Series:
    """Played games: 1, an emergency 0. Upcoming rows: their named_weight; without one, neutral (NaN)."""
    played = pd.Series(np.where(g["position"].map(position_group) == "emergency", 0.0, 1.0), index=g.index)
    given = g["named_weight"].astype(float) if "named_weight" in g else pd.Series(np.nan, index=g.index)
    return played.where(g["played"].astype(bool), given)


def _rescaled(g: pd.DataFrame, share: pd.Series, weight: pd.Series) -> tuple[pd.Series, pd.Series]:
    supply = (share * weight).groupby([g["game_key"], g["team"]]).transform("sum")
    adj = (share / supply.clip(lower=SUPPLY_FLOOR)).clip(upper=1.0)
    neutral = weight.isna()
    return supply.mask(neutral, 1.0), adj.mask(neutral, share)


def absence_columns(g: pd.DataFrame) -> pd.DataFrame:
    """Every part's columns except cl_share, and weights_known (0 on a neutral row), from rows with hitout_share,
    cl_share, short_hitouts and long_hitouts."""
    weight = _row_weights(g)
    out = pd.DataFrame({"weights_known": weight.notna().astype(float)}, index=g.index)
    for name, share in (("ho", g["hitout_share"]), ("cl", g["cl_share"])):
        out[f"{name}_supply"], out[f"{name}_adj"] = _rescaled(g, share, weight)
        out[f"{name}_gain"] = out[f"{name}_adj"] - share
    move = np.log((out["ho_adj"] + FORM_EPS) / (g["hitout_share"] + FORM_EPS)).clip(-FORM_LIMIT, FORM_LIMIT)
    out["ho_form_short"] = g["short_hitouts"] + move
    out["ho_form_long"] = g["long_hitouts"] + move
    return out
