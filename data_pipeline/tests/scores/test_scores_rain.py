import pandas as pd
import pytest

from scores.rain import apply_cuts, fit_cuts


def games(rows):
    return pd.DataFrame(rows, columns=["season", "rain_mm", "base", "actual"])


def test_the_cut_is_the_wet_games_shortfall_shrunk_by_twenty_games():
    wet = [(2018, 8.0, 160.0, 144.0)] * 20          # 10% short; 20 games -> half of it kept
    cuts = fit_cuts(games(wet + [(2018, 0.0, 160.0, 160.0)] * 5))
    assert cuts == {"wet": pytest.approx(0.05), "very_wet": 0.0}


def test_a_low_scoring_season_is_not_rain():
    low = [(2019, r, 160.0, 150.0) for r in (0.0, 1.0, 8.0, 9.0, 20.0)]
    assert fit_cuts(games(low)) == {"wet": 0.0, "very_wet": 0.0}


def test_a_roofed_game_is_not_part_of_the_dry_comparison():
    rows = [(2019, 0.0, 160.0, 160.0), (2019, float("nan"), 160.0, 260.0), (2019, 8.0, 160.0, 160.0)]
    assert fit_cuts(games(rows))["wet"] == 0.0


def test_rain_never_raises_a_total():
    assert fit_cuts(games([(2018, 8.0, 160.0, 200.0), (2018, 0.0, 160.0, 160.0)]))["wet"] == 0.0


def test_bands_start_at_5_and_15mm_and_other_games_are_unchanged():
    rain = pd.Series([4.9, 5.0, 14.9, 15.0, float("nan"), None], dtype=float)
    out = apply_cuts(pd.Series([100.0] * 6), rain, {"wet": 0.1, "very_wet": 0.2})
    assert list(out) == pytest.approx([100, 90, 90, 80, 100, 100])


def test_no_wet_games_no_cuts():
    assert fit_cuts(games([(2018, 0.0, 160.0, 150.0)])) == {"wet": 0.0, "very_wet": 0.0}
