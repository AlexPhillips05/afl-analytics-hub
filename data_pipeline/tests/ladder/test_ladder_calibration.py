import pytest

from ladder.calibration import share_remaining, stage_sigma
from ladder.run import LadderRun, describe


def test_share_remaining_runs_from_one_before_the_season_to_zero_at_the_end():
    assert share_remaining(0, 207) == 1.0
    assert share_remaining(207, 0) == 0.0
    assert share_remaining(54, 153) == pytest.approx(153 / 207)
    assert share_remaining(0, 0) == 0.0


def test_stage_sigma_is_sigma0_before_the_season_and_zero_at_the_end():
    assert stage_sigma(1.0, 80.0, 1.5) == 80.0
    assert stage_sigma(0.0, 80.0, 1.5) == 0.0
    assert stage_sigma(0.5, 80.0, 1.0) == pytest.approx(40.0)
    assert stage_sigma(0.5, 80.0, 2.0) < stage_sigma(0.5, 80.0, 1.0)   # larger k shrinks faster


def test_describe_reports_the_strength_spread():
    run = LadderRun(season=2027, clubs=18, remaining=207, as_of=None, after_round=-1, sigma=64.0, top=[],
                    flag=[])

    assert "±64 Elo" in describe(run)
