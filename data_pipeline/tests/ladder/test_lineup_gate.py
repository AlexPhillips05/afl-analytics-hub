import math

import pytest

from ladder.fitting import ScoreRow
from ladder.lineup_gate import LossRow, club_loss_rows, loso_fits, paired_test
from ladder.simulate import Projection


def _row(season, losses):
    return ScoreRow(season, None, 1.0, 1, tuple(losses))


def test_loso_fits_each_season_on_the_others():
    # One checkpoint per season with all of the season left (share 1.0, so k has no effect), losses over the 21-point
    # sigma grid (0..200), lowest at grid index best_at.
    best_at = {2022: 5, 2023: 5, 2024: 15}
    rows = {s: [_row(s, [abs(i - b) + 1.0 for i in range(21)])] for s, b in best_at.items()}
    fits = loso_fits(rows)
    assert fits[2024].sigma0 == 50 and fits[2024].k == 0.0     # 2022 + 2023 both best at grid index 5 (sigma 50)
    assert fits[2022].sigma0 == 50      # 2023 (best 50) + 2024 (best 150) are flat from 50 to 150: first best wins


def test_club_loss_rows_two_per_club():
    p = Projection(team="Sydney", expected_wins=15.0, expected_points=60.0, expected_percentage=120.0,
                   finals=0.9, top4=0.5, first=0.2, positions=(1.0,))
    rows = club_loss_rows(2026, 3, [p], {"Sydney": 2}, 10)
    assert [(r.kind, round(r.loss, 6)) for r in rows] == [("finals", round(-math.log(0.9), 6)),
                                                          ("top4", round(-math.log(0.5), 6))]


def test_paired_test_clusters_by_club_season():
    a = [LossRow(2026, t, r, "finals", 1.0) for t in ("A", "B") for r in (1, 2)]
    b = [LossRow(2026, "A", 1, "finals", 0.8), LossRow(2026, "A", 2, "finals", 0.8),
         LossRow(2026, "B", 1, "finals", 0.9), LossRow(2026, "B", 2, "finals", 0.9)]
    out = paired_test(a, b)
    assert out["diff"] == pytest.approx(-0.15)
    # cluster sums of (d - diff): A: 2 * (-0.2 + 0.15) = -0.1; B: 2 * (-0.1 + 0.15) = 0.1 -> se = sqrt(0.02) / 4
    assert out["se"] == pytest.approx(math.sqrt(2 * 0.02) / 4)
    assert out["clusters"] == 2 and out["rows"] == 4
    with pytest.raises(ValueError):
        paired_test(a, b[:3])


def test_paired_test_single_cluster_is_nan():
    a = [LossRow(2026, "A", r, "finals", 1.0) for r in (1, 2)]
    b = [LossRow(2026, "A", r, "finals", 0.8) for r in (1, 2)]
    out = paired_test(a, b)
    assert math.isnan(out["se"]) and math.isnan(out["z"])
    assert not out["z"] <= -2
