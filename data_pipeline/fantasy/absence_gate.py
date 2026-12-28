"""Which absence parts (fantasy/absences.py) the per-game model uses: each is tested on its own, in order, against the
model with the parts accepted so far. Pure."""
import numpy as np
import pandas as pd

from fantasy.absences import NEEDS, PARTS, RUCK_SHARE
from fantasy.evaluate import MIN_Z

OUT_SUPPLY, BACK_SUPPLY = 0.7, 1.15     # a main ruck out / another ruck back in
MID_SHARE = 0.03                        # recent clearance share of a player with a midfield role


def clustered_diff(candidate, baseline, actual, clusters) -> tuple[float, float]:
    """Mean of |candidate error| - |baseline error| (negative = candidate better), standard error clustered (by
    game)."""
    c, b, a = (np.asarray(v, float) for v in (candidate, baseline, actual))
    d = np.abs(c - a) - np.abs(b - a)
    sums = pd.Series(d - d.mean()).groupby(np.asarray(clusters)).sum().to_numpy()
    g = len(sums)
    return float(d.mean()), float(np.sqrt((sums ** 2).sum() * g / max(g - 1, 1)) / len(d))


def choose_parts(score, actual, clusters) -> tuple[tuple[str, ...], list[dict]]:
    """(parts kept, one result per part). `score(parts)`: expected scores of the model with those parts, aligned with
    `actual` and `clusters`."""
    kept, base, results = (), score(()), []
    for part in PARTS:
        if part in NEEDS and NEEDS[part] not in kept:
            results.append({"part": part, "tested": False, "kept": False})
            continue
        candidate = score((*kept, part))
        diff, se = clustered_diff(candidate, base, actual, clusters)
        keep = bool(diff < -MIN_Z * se)
        results.append({"part": part, "tested": True, "diff": diff, "se": se, "kept": keep})
        if keep:
            kept, base = (*kept, part), candidate
    return kept, results


def situations(rows: pd.DataFrame, before, after) -> dict:
    """Bias (actual minus expected) and MAE before and after, for players whose team's shares changed and the rest."""
    ruck, mid = rows["hitout_share"] >= RUCK_SHARE, rows["cl_share"] >= MID_SHARE
    low, high = rows.loc[mid, "cl_supply"].quantile([0.1, 0.9]) if mid.any() else (0.0, 0.0)
    groups = {"main ruck out": ruck & (rows["ho_supply"] < OUT_SUPPLY),
              "ruck back in": ruck & (rows["ho_supply"] > BACK_SUPPLY),
              "midfielders out": ~ruck & mid & (rows["cl_supply"] < low),
              "midfielders back in": ~ruck & mid & (rows["cl_supply"] > high)}
    changed = np.logical_or.reduce([m.to_numpy() for m in groups.values()])
    groups = {"all": pd.Series(True, index=rows.index), **groups,
              "everyone else": pd.Series(~changed, index=rows.index)}
    actual = rows["fantasy_points"].to_numpy(float)
    b, a = actual - np.asarray(before, float), actual - np.asarray(after, float)
    out = {}
    for name, m in groups.items():
        m = m.to_numpy()
        if m.any():
            out[name] = {"rows": int(m.sum()), "bias_before": float(b[m].mean()), "bias_after": float(a[m].mean()),
                         "mae_before": float(np.abs(b[m]).mean()), "mae_after": float(np.abs(a[m]).mean())}
    return out
