import numpy as np
import pandas as pd
import pytest

from layer2.evaluate import TARGET
from lineups.model import fit_lineup
from tip_experiments.effects import TERMS, Effect, add_points, effect_passes, fit_effects, term_points
from tip_experiments.gate import LIVE_KEY, choose, compare, grid_oof, holdout_if_passed, term_oof


def frame(seed=0, per_season=150, effect=0.0, noise=30.0):
    rng = np.random.default_rng(seed)
    seasons = np.repeat(np.arange(2002, 2022), per_season)
    n = len(seasons)
    f = pd.DataFrame({"season": seasons, "round_number": rng.integers(0, 24, n), "is_final": rng.random(n) < 0.05,
                      "home_team": "A", "away_team": "B", "elo_diff": rng.normal(0, 120, n),
                      "vai_diff": rng.choice([15.0, 70.0], n), "lineup_diff": rng.normal(0, 8, n)})
    for term in TERMS[:3]:
        f[term] = rng.choice([-1.0, 0.0, 1.0], n, p=[0.1, 0.8, 0.1])
    f["final_vai"] = f["vai_diff"].where(f["is_final"], 0.0)
    f[TARGET] = (0.12 * (f["elo_diff"] + f["vai_diff"]) + 0.6 * f["lineup_diff"] + effect * f["long_short"]
                 + rng.normal(0, noise, n))
    return f


def test_a_planted_effect_is_recovered_and_passes():
    f = frame(effect=-15.0)
    e = fit_effects(f, f.index)["long_short"]
    assert e.points == pytest.approx(-15, abs=4)
    assert e.games == int((f["long_short"] != 0).sum())
    assert effect_passes("long_short", e)


def test_pass_rule():
    assert not effect_passes("long_short", Effect(5.0, 1.0, 100))      # travel must hurt
    assert not effect_passes("long_short", Effect(-2.4, 1.0, 100))
    assert effect_passes("final_vai", Effect(0.05, 0.01, 100))         # either direction


def test_zero_points_leave_the_live_model_unchanged():
    f = frame()
    fit = fit_lineup(f, f.index)
    margin, prob = add_points(fit, f, np.zeros(len(f)))
    np.testing.assert_allclose(margin, fit.margin(f))
    np.testing.assert_allclose(prob, fit.prob(f))
    up_margin, up_prob = add_points(fit, f, np.full(len(f), 6.0))
    np.testing.assert_allclose(up_margin, margin + 6)
    assert (up_prob > prob).all()


def test_term_points_adds_only_the_chosen_terms():
    f = frame()
    effects = {t: Effect(-4.0, 1.0, 10) for t in TERMS}
    np.testing.assert_allclose(term_points(effects, ["long_short"], f), -4.0 * f["long_short"])
    np.testing.assert_allclose(term_points(effects, [], f), 0.0)


def grid(good=(4.0, 0.7, 34.0)):
    f = frame(noise=5.0)
    rng = np.random.default_rng(1)
    worse = f.assign(elo_diff=f["elo_diff"] + rng.normal(0, 150, len(f)))
    return {LIVE_KEY: worse, good: f}


def test_the_grid_picks_the_better_settings_without_seeing_the_validation_season():
    frames = grid()
    assert choose(frames, 2013, 2016) == (4.0, 0.7, 34.0)
    _, picks = grid_oof(frames)
    flipped = {k: v.assign(**{TARGET: v[TARGET].where(v["season"] < 2017, -v[TARGET])}) for k, v in frames.items()}
    assert grid_oof(flipped)[1][2017] == picks[2017]
    assert set(picks) == {2014, 2015, 2016, 2017, 2018, 2019, 2021}


def test_ties_go_to_the_live_settings():
    f = frame()
    assert choose({(4.0, 0.7, 50.0): f, LIVE_KEY: f, (0.0, 0.9, 34.0): f}, 2013, 2016) == LIVE_KEY


def test_compare_needs_two_standard_errors_and_better_bits():
    frames = grid()
    f = frames[LIVE_KEY]
    live, _ = grid_oof({LIVE_KEY: f})
    better, _ = grid_oof({LIVE_KEY: frames[(4.0, 0.7, 34.0)]})
    assert compare(better, live, f)["usual_bar"]
    same = compare(live, live, f)
    assert not same["usual_bar"] and same["not_worse"] and same["z"] == 0
    assert not compare(live, better, f)["not_worse"]


def test_term_check_helps_when_the_effect_is_real():
    f = frame(effect=-15.0, noise=10.0)
    live, _ = grid_oof({LIVE_KEY: f})
    assert compare(term_oof(f, "long_short"), live, f)["mae_diff"] < 0


def test_the_holdout_is_not_scored_when_nothing_passed():
    def scorer():
        raise AssertionError("holdout scored")
    assert holdout_if_passed([], scorer) is None
    assert holdout_if_passed(["list strength"], lambda: {"ok": 1}) == {"ok": 1}
