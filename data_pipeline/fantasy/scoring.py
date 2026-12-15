"""AFL Fantasy scoring: the nine counted stats and their points. Pure."""
import numpy as np
import pandas as pd

STATS = ("kicks", "handballs", "marks", "tackles", "frees_for", "frees_against", "hitouts", "goals", "behinds")
WEIGHTS = {"kicks": 3, "handballs": 2, "marks": 3, "tackles": 4, "frees_for": 1, "frees_against": -3,
           "hitouts": 1, "goals": 6, "behinds": 1}
WEIGHT_VECTOR = np.array([WEIGHTS[s] for s in STATS], dtype=float)


def fantasy_score(counts):
    """Fantasy points from stat counts: a DataFrame or dict with the STATS columns, or an array whose last axis holds
    the nine STATS in order."""
    if isinstance(counts, (pd.DataFrame, dict)):
        return sum(WEIGHTS[s] * counts[s] for s in STATS)
    return np.asarray(counts, dtype=float) @ WEIGHT_VECTOR
