"""The 2025 check of the price formula and the projected prices (marks set before it was run). Pure."""
import numpy as np
import pandas as pd

from fantasy_classic.prices import next_price, weigh

ROUNDS = (6, 12)
MAX_MEDIAN_ERROR = 2000
RANGE = (0.70, 0.90)


def formula_errors(actual: dict[str, dict[int, int]], scores: dict[str, dict[int, float]],
                   magic: dict[int, float]) -> pd.Series:
    """|formula - real| for every price change after a game: the real price before, the real scores, `magic` by round.
    `actual`: player -> round -> the price for that round (round 7's is the one after Round 6)."""
    errors = []
    for player, prices in actual.items():
        played = scores.get(player, {})
        for r, m in magic.items():
            if r < 1 or r not in played or r not in prices or r + 1 not in prices:
                continue
            latest = [played[k] for k in sorted(played, reverse=True) if k <= r][:5]
            points, missing = weigh(latest + [np.nan] * (5 - len(latest)))
            errors.append(abs(float(next_price(prices[r], points, missing, m)) - prices[r + 1]))
    return pd.Series(errors, dtype=float)


def verdict(errors: pd.Series, frame: pd.DataFrame) -> dict:
    """`frame`: round (one of ROUNDS), start, real, price, price_p10, price_p90 per player."""
    out = {"formula": {"changes": len(errors), "median_error": float(errors.median()),
                       "mean_error": float(errors.mean()), "pass": bool(errors.median() <= MAX_MEDIAN_ERROR)}}
    better = []
    for r in ROUNDS:
        f = frame[frame["round"] == r]
        mine, still = float((f["price"] - f["real"]).abs().mean()), float((f["start"] - f["real"]).abs().mean())
        better.append(mine < still)
        out[f"round_{r}"] = {"players": len(f), "projected_mae": mine, "no_change_mae": still,
                             "bias": float((f["price"] - f["real"]).mean())}
    inside = frame["real"].between(frame["price_p10"], frame["price_p90"])
    wide = frame["price_p90"] > frame["price_p10"]
    share = float(inside[wide].mean())
    return {**out, "better": all(better), "inside": share, "inside_everyone": float(inside.mean()),
            "range": RANGE[0] <= share <= RANGE[1]}
