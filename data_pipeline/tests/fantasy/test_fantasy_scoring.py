import numpy as np
import pandas as pd

from fantasy.scoring import STATS, fantasy_score


def test_score_of_one_game():
    counts = dict(kicks=10, handballs=8, marks=5, tackles=4, frees_for=2, frees_against=1, hitouts=0, goals=2,
                  behinds=1)
    assert fantasy_score(counts) == 30 + 16 + 15 + 16 + 2 - 3 + 0 + 12 + 1


def test_frame_and_array_agree():
    frame = pd.DataFrame([{s: i + 1 for i, s in enumerate(STATS)}, {s: 0 for s in STATS}])
    np.testing.assert_allclose(fantasy_score(frame).to_numpy(), fantasy_score(frame[list(STATS)].to_numpy()))


def test_array_uses_last_axis():
    arr = np.zeros((2, 3, 9))
    arr[..., STATS.index("goals")] = 1
    np.testing.assert_allclose(fantasy_score(arr), np.full((2, 3), 6.0))
