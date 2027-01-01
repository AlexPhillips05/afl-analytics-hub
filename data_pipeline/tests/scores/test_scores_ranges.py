import numpy as np
import pytest

from scores.ranges import coverage, half_width, interval_score, latest_seasons


def test_half_width_covers_about_80_percent():
    rng = np.random.default_rng(0)
    e = rng.normal(0, 35, 4000)
    h = half_width(e)
    assert h == pytest.approx(1.2816 * 35, rel=0.05)
    assert coverage(rng.normal(0, 35, 4000), h) == pytest.approx(0.8, abs=0.02)


def test_scaled_width_grows_with_the_total():
    rng = np.random.default_rng(1)
    totals = rng.uniform(120, 220, 4000)
    c = half_width(rng.normal(0, 0.2, 4000) * totals, totals)
    assert c == pytest.approx(1.2816 * 0.2, rel=0.05)


def test_interval_score_by_hand():
    np.testing.assert_allclose(interval_score([10, -50], [40, 40]), [80, 80 + 10 * 10])


def test_latest_seasons_skips_2020():
    have = [2014, 2015, 2016, 2017, 2018, 2019, 2021]
    assert latest_seasons(have, 2018) == [2014, 2015, 2016, 2017]
    assert latest_seasons(have, 2022) == [2017, 2018, 2019, 2021]
    with pytest.raises(ValueError):
        latest_seasons(have, 2016)
