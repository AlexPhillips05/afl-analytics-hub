from datetime import date

import pandas as pd
import pytest

from weather.link import fixture_weather
from weather.wet import (VERY_WET, WET, adjusted_score, band, clustered_paired, fit_multipliers)


def test_fixture_weather_prefers_observed_then_forecast_and_skips_unknown_days():
    fixtures = pd.DataFrame({"fixture_id": ["a", "b", "c"], "venue": ["M.C.G.", "M.C.G.", "Docklands"],
                             "local_date": [date(2026, 4, 1), date(2026, 4, 8), date(2026, 4, 1)]})
    raw = pd.DataFrame({
        "venue": ["M.C.G.", "M.C.G.", "M.C.G."], "date": [date(2026, 4, 1), date(2026, 4, 1), date(2026, 4, 8)],
        "kind": ["forecast", "observed", "forecast"], "rain_mm": [9.0, 12.5, 3.0], "wind_kmh": [20.0, 25.0, 15.0]})
    rows = fixture_weather(fixtures, raw)
    assert rows.to_dict("records") == [
        {"fixture_id": "a", "kind": "observed", "rain_mm": 12.5, "wind_kmh": 25.0},
        {"fixture_id": "b", "kind": "forecast", "rain_mm": 3.0, "wind_kmh": 15.0},
    ]   # Docklands (roof) has no weather rows, so no row


def test_bands():
    assert (WET, VERY_WET) == (5.0, 15.0)
    assert [band(x) for x in (None, float("nan"), 0.0, 4.9, 5.0, 14.9, 15.0, 40.0)] == [
        None, None, None, None, "wet", "wet", "very_wet", "very_wet"]


def test_multipliers_are_bucket_means_of_each_game_over_its_season_average():
    games = pd.DataFrame({
        "season": [2015] * 4 + [2016] * 2,
        "rain_mm": [0.0, 0.0, 8.0, None, 20.0, 0.0],     # None: a roofed or unknown ground (in the average only)
        "marks": [200, 200, 150, 250, 100, 140],
        "tackles": [100, 100, 130, 70, 150, 110],
    })
    m = fit_multipliers(games, ["marks", "tackles"])
    # 2015 average marks 200; the wet game 150 -> 0.75. 2016 average 120; the very wet game 100 -> 0.8333.
    assert m["wet"]["marks"] == pytest.approx(0.75)
    assert m["very_wet"]["marks"] == pytest.approx(100 / 120)
    assert m["wet"]["tackles"] == pytest.approx(1.30)
    assert m["very_wet"]["tackles"] == pytest.approx(150 / 130)
    assert m["counts"] == {"wet": 1, "very_wet": 1}


def test_adjusted_score_moves_each_stat_by_its_multiplier_at_its_fantasy_weight():
    stats = {"kicks": 10.0, "handballs": 8.0, "marks": 5.0, "tackles": 4.0, "frees_for": 1.0, "frees_against": 1.0,
             "hitouts": 0.0, "goals": 1.0, "behinds": 1.0}
    mult = {"marks": 0.8, "tackles": 1.25}          # stats not listed are unchanged
    # marks 5 x 3 x -0.2 = -3; tackles 4 x 4 x 0.25 = +4
    assert adjusted_score(90.0, stats, mult) == pytest.approx(91.0)
    assert adjusted_score(90.0, stats, {}) == 90.0


def test_clustered_paired_difference():
    frame = pd.DataFrame({"cluster": ["g1", "g1", "g2", "g2", "g3"], "diff": [-1.0, -3.0, 0.0, -2.0, 1.0]})
    out = clustered_paired(frame)
    assert out["n"] == 5 and out["clusters"] == 3
    assert out["mean"] == pytest.approx(-1.0)
    # cluster sums minus n_g x mean: g1 -4+2=-2, g2 -2+2=0, g3 1+1=2 -> var = 3/2 x 8 / 25 ; se = sqrt(0.48)
    assert out["se"] == pytest.approx(0.48 ** 0.5)
    assert out["z"] == pytest.approx(-1.0 / 0.48 ** 0.5)


def test_wet_scores_apply_each_rows_band_and_leave_dry_rows_null():
    from weather.wet import wet_scores

    stats = {"kicks": 10.0, "handballs": 8.0, "marks": 5.0, "tackles": 4.0, "frees_for": 1.0, "frees_against": 1.0,
             "hitouts": 0.0, "goals": 1.0, "behinds": 1.0}
    rows = pd.DataFrame([{**stats, "expected_score": 90.0, "rain_mm": r} for r in (2.0, 8.0, 20.0, None)])
    mult = {"wet": {"marks": 0.8}, "very_wet": {"tackles": 1.25}}
    out = wet_scores(rows, mult)
    assert out[0] is None and out[3] is None
    assert out[1] == pytest.approx(87.0)      # marks 5 x 3 x -0.2
    assert out[2] == pytest.approx(94.0)      # tackles 4 x 4 x 0.25
