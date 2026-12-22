import numpy as np
import pandas as pd

from fantasy_projection.aging import AgeCurve
from fantasy_projection.calibration import Calibration, adjustment
from fantasy_projection.development import (BAND_LABELS, Development, age_band, choose_development, development_features,
                                            fit_development, gate_development)


def _games(rows):
    return pd.DataFrame(rows, columns=["player_id", "season", "date", "fantasy_points", "is_final", "played"])


def test_age_bands():
    assert age_band([19.0, 21.99, 22.0, 23.9, 24.0, 26.9, 27.0, 29.9, 30.0, 31.9, 32.0, np.nan]).tolist() == \
        [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 2]                    # NaN age reads as 25
    assert len(BAND_LABELS) == 6


def test_features_established_over_two_seasons_and_late_form():
    d = pd.Timestamp("2026-04-01")
    rows = [("hot", 2026, d + pd.Timedelta(days=7 * i), 60.0 if i < 10 else 100.0, False, True) for i in range(15)]
    rows += [("split", 2025, d - pd.Timedelta(days=400 - i), 50.0, False, True) for i in range(6)]
    rows += [("split", 2026, d + pd.Timedelta(days=7 * i), 50.0, False, True) for i in range(4)]
    rows += [("few", 2026, d, 80.0, False, True), ("few", 2026, d, 200.0, True, True)]   # a final doesn't count
    f = development_features(_games(rows), 2027).set_index("player_id")
    assert f.loc["hot", "established"] and f.loc["split", "established"] and not f.loc["few", "established"]
    season_avg = (10 * 60 + 5 * 100) / 15
    assert abs(f.loc["hot", "form_gap"] - np.log((100 + 10) / (season_avg + 10))) < 1e-12
    assert f.loc["split", "form_gap"] == 0.0                     # 4 games last season: fewer than 5
    assert f.loc["few", "form_gap"] == 0.0


def _players(**cols):
    base = {"age": [25.0], "established": [True], "form_gap": [0.0], "games_so_far": [0]}
    return pd.DataFrame({**base, **cols})


def test_multiplier_cells_form_and_fade():
    a = tuple((0.0, 0.0) for _ in range(6))
    a = ((-0.10, 0.05),) + a[1:]                                  # <= 21: fringe -10%, established +5%
    dev = Development(a, w0=0.5, w1=-0.1, fade_games=6.0)
    assert abs(dev.for_players(_players(age=[20.0]))[0] - np.exp(0.05)) < 1e-12
    assert abs(dev.for_players(_players(age=[20.0], established=[False]))[0] - np.exp(-0.10)) < 1e-12
    # form: w = 0.5 - 0.1 * (24 - 22) = 0.3 at age 24
    assert abs(dev.for_players(_players(age=[24.0], form_gap=[0.2]))[0] - np.exp(0.3 * 0.2)) < 1e-12
    # after 6 games the effect is halved
    assert abs(dev.for_players(_players(age=[20.0], games_so_far=[6]))[0] - np.exp(0.5 * 0.05)) < 1e-12
    assert Development(tuple((0.0, 0.0) for _ in range(6))).for_players(_players()).tolist() == [1.0]


def test_age_curve_for_players_and_calibration_adjustment():
    curve = AgeCurve(0.0, -0.01)
    assert abs(curve.for_players(_players(age=[np.nan]))[0] - 1.0) < 1e-12      # NaN reads as 25
    assert abs(curve.for_players(_players(age=[27.0]))[0] - np.exp(-0.04)) < 1e-12
    cal = Calibration(None, 0.1, curve, "t")
    assert adjustment(cal) is curve
    dev = Development(tuple((0.0, 0.0) for _ in range(6)))
    cal.development = dev
    assert adjustment(cal) is dev


def _rest_frame(true: Development, n=6000, seed=0):
    rng = np.random.default_rng(seed)
    fr = pd.DataFrame({"season": rng.choice([2015, 2016, 2017, 2018], n),
                       "after_round": rng.choice([-1, 3, 10], n), "age": rng.uniform(19, 34, n),
                       "established": rng.random(n) < 0.7, "form_gap": rng.normal(0, 0.15, n),
                       "projected": rng.uniform(50, 110, n), "rest_games": rng.integers(3, 23, n)})
    fr["games_so_far"] = np.where(fr["after_round"] < 0, 0, fr["after_round"])
    fr["actual"] = fr["projected"] * true.for_players(fr) * np.exp(rng.normal(0, 0.08, n))
    return fr


TRUE = Development(((-0.12, 0.06), (-0.05, 0.03), (0.0, 0.0), (0.0, -0.02), (-0.03, -0.05), (-0.06, -0.08)),
                   w0=0.4, w1=-0.05, fade_games=6.0)


def test_fit_recovers_the_shape_and_centres_it():
    fr = _rest_frame(TRUE)
    dev = fit_development(fr, 6.0, 0.0)
    a, t = np.asarray(dev.a), np.asarray(TRUE.a)
    pre = fr["after_round"] < 0
    level = np.average(TRUE.log_effect(fr.age[pre], fr.established[pre], 0 * fr.form_gap[pre]),
                       weights=fr.rest_games[pre])
    assert np.max(np.abs((a - (t - level)))) < 0.02                # the same shape, less the pre-season level
    assert abs(dev.w0 - 0.4) < 0.1 and abs(dev.w1 + 0.05) < 0.03


def test_fit_centres_the_full_pre_season_effect_including_form():
    fr = _rest_frame(TRUE)
    fr["form_gap"] += 0.1                                          # a league-wide form shift must not leak into the level
    rng = np.random.default_rng(5)
    fr["actual"] = fr["projected"] * TRUE.for_players(fr) * np.exp(rng.normal(0, 0.08, len(fr)))
    dev = fit_development(fr, 6.0, 0.0)
    pre = fr["after_round"] < 0
    eff = dev.log_effect(fr.age[pre], fr.established[pre], fr.form_gap[pre])
    assert abs(np.average(eff, weights=fr.rest_games[pre])) < 1e-9


def test_ridge_shrinks_the_form_weight():
    fr = _rest_frame(TRUE)
    assert abs(fit_development(fr, 6.0, 1.0).w0) < abs(fit_development(fr, 6.0, 0.0).w0)


def test_choose_picks_the_true_fade_and_reports_the_grid():
    dev, report = choose_development(_rest_frame(TRUE))
    assert dev.fade_games == 6.0
    assert set(report["grid"]) == {f"{g}/{r}" for g in (3.0, 6.0, 12.0) for r in (0.0, 0.01, 0.1, 1.0)}


def test_gate_passes_a_real_effect_and_fails_none():
    fit, gate = _rest_frame(TRUE, seed=1), _rest_frame(TRUE, seed=2)
    dev = fit_development(fit, 6.0, 0.0)
    passed, report = gate_development(dev, AgeCurve(), gate)
    assert passed and report["early"]["diff"] < 0
    flat = Development(tuple((0.0, 0.0) for _ in range(6)))
    noise = _rest_frame(flat, seed=3)
    passed, _ = gate_development(fit_development(_rest_frame(flat, seed=4), 6.0, 0.0), AgeCurve(), noise)
    assert not passed
