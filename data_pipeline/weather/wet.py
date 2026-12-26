"""Wet-weather effect on fantasy stats: rain bands, per-stat multipliers and the adjusted expected score. Pure.

A multiplier is how a stat's game total in a rain band compares with its season's average game (every game of the
season, roofed and dry included: the average conditions the fantasy model's expectations reflect). Measured on
team-game totals, so it is the game's effect on the stat; applied to every player in the game alike, a player's
expected score moves by his own stat mix (a marking forward loses, a tackler gains).
"""
import math

import numpy as np
import pandas as pd

from fantasy.scoring import WEIGHTS

WET = 5.0         # mm of rain on the day at the ground: the wet tag
VERY_WET = 15.0
BANDS = ("wet", "very_wet")


def band(rain_mm) -> str | None:
    if rain_mm is None or (isinstance(rain_mm, float) and math.isnan(rain_mm)) or rain_mm < WET:
        return None
    return "very_wet" if rain_mm >= VERY_WET else "wet"


def fit_multipliers(games: pd.DataFrame, stats) -> dict:
    """games: one row per game (season, rain_mm (NaN: roof or unknown), the stats' game totals) -> {band: {stat: m}}
    plus counts {band: games}."""
    ratios = games[list(stats)] / games.groupby("season")[list(stats)].transform("mean")
    bands = games["rain_mm"].map(band)
    out: dict = {"counts": {}}
    for b in BANDS:
        rows = ratios[bands == b]
        out[b] = {s: float(rows[s].mean()) for s in stats}
        out["counts"][b] = int(len(rows))
    return out


def adjusted_score(expected_score: float, stats: dict, multipliers: dict) -> float:
    """The expected score with each stat scaled by its multiplier (missing: unchanged), at its fantasy weight."""
    return expected_score + sum(WEIGHTS[s] * stats[s] * (m - 1.0) for s, m in multipliers.items())


def clustered_paired(frame: pd.DataFrame) -> dict:
    """frame (cluster, diff) -> mean diff with a cluster-robust standard error (G/(G-1) correction) and z."""
    n = len(frame)
    mean = float(frame["diff"].mean())
    by = frame.groupby("cluster")["diff"].agg(["sum", "size"])
    g = len(by)
    resid = by["sum"] - by["size"] * mean
    se = float(np.sqrt(g / (g - 1) * (resid ** 2).sum()) / n) if g > 1 else float("nan")
    return {"n": n, "clusters": g, "mean": mean, "se": se, "z": mean / se if se else float("nan")}


def wet_scores(rows: pd.DataFrame, multipliers: dict) -> list[float | None]:
    """Per row (expected_score, the STATS, rain_mm): the wet-adjusted expected score, or None below 5mm or unknown."""
    from fantasy.scoring import STATS

    out: list[float | None] = []
    for r in rows.itertuples():
        b = band(None if pd.isna(r.rain_mm) else float(r.rain_mm))
        out.append(None if b is None else adjusted_score(float(r.expected_score),
                                                         {s: float(getattr(r, s)) for s in STATS}, multipliers[b]))
    return out
