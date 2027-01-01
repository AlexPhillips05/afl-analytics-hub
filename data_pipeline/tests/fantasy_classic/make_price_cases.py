"""Write price_cases.json, the price formula's cases shared with the website (frontend/lib/classic-squad/edits.ts). Run
from data_pipeline after changing fantasy_classic/prices.py:
    PYTHONPATH=. python tests/fantasy_classic/make_price_cases.py"""
import json
from pathlib import Path

import numpy as np

from fantasy_classic.prices import next_price, weigh

PATH = Path(__file__).parent / "price_cases.json"
CASES = [(1_024_000, [91, 104], 9760), (827_000, [96, 74, 79], 9760), (1_074_000, [103, 119, 78, 127, 106], 9942),
         (230_000, [55], 10_500), (396_000, [0, 29, 49, 41, 22], 9942), (500_000, [], 10_000)]


def rows() -> list[dict]:
    out = []
    for old, scores, magic in CASES:
        points, missing = weigh(scores + [np.nan] * (5 - len(scores)))
        price = round(float(next_price(old, points, missing, magic)), 4)
        out.append({"old": old, "scores": scores, "magic": magic, "price": price})
    return out


if __name__ == "__main__":
    PATH.write_text(json.dumps(rows(), indent=2) + "\n")
