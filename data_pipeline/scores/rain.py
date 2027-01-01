"""How much a wet day takes off a predicted total: one share per rain band (the site's wet tag, weather/wet.py). Pure.

A wet game's error (actual - base total) is measured against the mean error of its season's dry open-air games, so a
season's general scoring drift never passes as rain.
"""
from collections.abc import Mapping

import pandas as pd

from weather.wet import BANDS, band

SHRINK = 20     # games


def rain_bands(rain: pd.Series) -> pd.Series:
    """'wet', 'very_wet' or None (under 5mm, a roof, no data) per game."""
    return rain.astype(float).map(band).astype(object).where(lambda b: b.notna(), None)


def fit_cuts(games: pd.DataFrame) -> dict[str, float]:
    """games (season, rain_mm (NaN: roof or no data), base, actual) -> {band: share of the total to take off}.
    Shrunk towards none by SHRINK games, and never below 0: rain can't raise a score."""
    error = games["actual"] - games["base"]
    bands = rain_bands(games["rain_mm"])
    dry = games["rain_mm"].notna() & bands.isna()
    drift = games["season"].map(error[dry].groupby(games["season"][dry]).mean()).fillna(0.0)
    cuts = {}
    for b in BANDS:
        rows = bands == b
        n, base = int(rows.sum()), float(games["base"][rows].sum())
        share = -float((error - drift)[rows].sum()) / base if n else 0.0
        cuts[b] = max(0.0, share * n / (n + SHRINK))
    return cuts


def apply_cuts(base: pd.Series, rain: pd.Series, cuts: Mapping[str, float]) -> pd.Series:
    """The totals with each wet game's cut taken off; every other game unchanged."""
    return base * (1.0 - rain_bands(rain).map(lambda b: cuts.get(b, 0.0) if b else 0.0).astype(float))
