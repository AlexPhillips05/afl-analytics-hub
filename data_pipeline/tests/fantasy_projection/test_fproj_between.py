import numpy as np
import pandas as pd
import pytest

from fantasy_projection import between
from fantasy_projection.aging import AgeCurve
from fantasy_projection.between import (TERMS, BetweenSeason, add_season_features, breakdown, choose_between,
                                        clustered_diff, eligible, fit_between, gate_between, season_features)
from fantasy_projection.calibration import Calibration, adjustment

CURVE = AgeCurve(0.004, -0.0015)


def _games(player, season, scores, is_final=False):
    return pd.DataFrame({"player_id": player, "season": season, "fantasy_points": scores, "is_final": is_final,
                         "played": True, "date": pd.Timestamp(f"{season}-04-01")})


def test_season_features():
    h = pd.concat([_games("vet", 2018, [90.0] * 12), _games("vet", 2019, [100.0] * 10),
                   _games("vet", 2020, [80.0] * 15),
                   _games("vet", 2020, [10.0], is_final=True), _games("vet", 2021, [500.0] * 5),
                   _games("kid", 2019, [150.0] * 9), _games("kid", 2020, [40.0] * 11),
                   _games("gone", 2019, [70.0] * 20)])
    f = season_features(h, 2021).set_index("player_id")
    assert f.loc["vet", "last_avg"] == pytest.approx(100.0)          # 80 / 0.8: 2020's quarters; the final is ignored
    assert f.loc["vet", "earlier_avg"] == pytest.approx(95.0)        # mean of the 2018 and 2019 averages
    assert f.loc["vet", "last_games"] == 15 and not f.loc["vet", "one_season"]
    assert f.loc["kid", "earlier_avg"] == f.loc["kid", "last_avg"]   # 9 games in 2019: too few
    assert f.loc["kid", "one_season"]
    assert "gone" not in f.index
    p = add_season_features(pd.DataFrame({"player_id": ["gone", "vet"]}), h, 2021)
    assert p["player_id"].tolist() == ["gone", "vet"] and p["last_games"].tolist() == [0, 15]
    assert p["one_season"].tolist() == [False, False]


def _players(**cols):
    base = {"player_id": ["p"], "age": [30.0], "games_so_far": [0], "last_games": [20], "last_avg": [100.0],
            "earlier_avg": [100.0], "one_season": [False], "proj_avg": [80.0]}
    return pd.DataFrame({**base, **cols})


def _model(fade_games=6.0, **terms):
    return BetweenSeason(tuple(terms.get(t, 0.0) for t in TERMS), fade_games, CURVE)


def test_correction_fades_into_the_age_curve():
    m = _model(last_gap=0.5)                                         # + 0.5 x (100 - 80) = 10 points
    curve = CURVE.multiplier(30.0)
    assert m.for_players(_players())[0] == pytest.approx(90 / 80)
    assert m.for_players(_players(games_so_far=[6]))[0] == pytest.approx(0.5 * curve + 0.5 * 90 / 80)
    assert m.for_players(_players(games_so_far=[10 ** 9]))[0] == pytest.approx(curve)


def test_who_keeps_the_age_curve():
    m, curve = _model(last_gap=0.5), CURVE.multiplier(30.0)
    for cols in ({"last_games": [9]}, {"proj_avg": [np.nan]}, {"proj_avg": [0.0]},
                 {"last_games": [0], "last_avg": [np.nan], "earlier_avg": [np.nan]}):
        assert m.for_players(_players(**cols))[0] == curve
    assert m.for_players(_players(age=[np.nan]))[0] == pytest.approx(90 / 80)


def test_limits():
    assert _model(const=500.0).for_players(_players())[0] == 1.33
    assert _model(const=-500.0).for_players(_players())[0] == 0.75


def test_each_term():
    young = _players(age=[21.0], last_avg=[90.0], earlier_avg=[70.0], one_season=[True])
    for term, points in {"earlier_gap": -20, "earlier_gap_young": -20, "level": 10, "young": 3, "old": 0,
                         "young_one_season": 3}.items():
        assert _model(**{term: 1.0}).correction(young)[0] == pytest.approx(points), term
    assert _model(old=1.0).correction(_players(age=[33.0]))[0] == 5.0
    assert _model(earlier_gap_young=1.0).correction(_players(age=[30.0], earlier_avg=[70.0]))[0] == 0.0
    elite = BetweenSeason((*[0.0] * len(TERMS), 1.0), 6.0, CURVE)
    assert elite.correction(_players(age=[33.0]))[0] == 5.0
    assert elite.correction(_players(age=[33.0], last_avg=[94.0]))[0] == 0.0


def test_adjustment_prefers_the_correction_and_reads_old_files():
    cal = Calibration(None, 0.1, CURVE, "t")
    assert adjustment(cal) is CURVE
    del cal.__dict__["between"]                                      # a joblib file from before this change
    assert adjustment(cal) is CURVE
    cal.between = _model()
    assert adjustment(cal) is cal.between


TRUE = dict(last_gap=0.5, earlier_gap=0.25, earlier_gap_young=-0.2, level=-0.1, young=1.5, old=-0.8,
            young_one_season=-1.0)


def _rest_frame(true, seasons=(2015, 2016, 2017, 2018), n=400, seed=0, noise=6.0):
    """n players a season, each at pre-season, round 4 and round 10."""
    rng = np.random.default_rng(seed)
    parts = []
    for season in seasons:
        last = rng.normal(78, 14, n)
        one = rng.random(n) < 0.2
        base = pd.DataFrame({"player_id": [f"{season}-{i}" for i in range(n)], "season": season,
                             "age": rng.uniform(19, 35, n), "last_games": 20, "last_avg": last,
                             "earlier_avg": np.where(one, last, last + rng.normal(-3, 9, n)), "one_season": one,
                             "proj_avg": last + rng.normal(-4, 7, n), "rest_games": 12})
        for after_round in (-1, 4, 10):
            parts.append(base.assign(after_round=after_round, games_so_far=max(after_round, 0)))
    fr = pd.concat(parts, ignore_index=True)
    fr["projected"] = fr["proj_avg"]
    fr["actual"] = (fr["projected"] * true.for_players(fr) + rng.normal(0, noise, len(fr))).clip(lower=1.0)
    return fr


def test_fit_recovers_the_coefficients_and_keeps_the_level():
    fr = _rest_frame(_model(**TRUE), n=1500)
    m, _ = fit_between(fr, 6.0, False, CURVE)
    got = dict(zip(TERMS, m.b))
    for term, value in TRUE.items():
        assert abs(got[term] - value) < (0.35 if term.startswith("young") else 0.12), term
    pre = fr[fr["after_round"] < 0]
    assert m.correction(pre).mean() == pytest.approx((pre["proj_avg"] * (CURVE.for_players(pre) - 1)).mean())


def test_fit_reads_2020_in_normal_length_points():
    fr = _rest_frame(_model(**TRUE), n=1500)
    short = fr.assign(season=2020, projected=fr["projected"] * 0.8, actual=fr["actual"] * 0.8)
    np.testing.assert_allclose(fit_between(short, 6.0, False, CURVE)[0].b, fit_between(fr, 6.0, False, CURVE)[0].b)


def test_choice_of_fade_and_elite_term():
    m, report = choose_between(_rest_frame(_model(**TRUE), n=1500), CURVE)
    assert m.fade_games == 6.0 and not m.elite and not report["elite"]["kept"]
    assert report["coefficients"]["const"]["se"] is None             # reset after the fit: the SE isn't its own
    assert report["coefficients"]["last_gap"]["se"] > 0
    true = BetweenSeason((*_model(**TRUE).b, 2.0), 6.0, CURVE)
    m, report = choose_between(_rest_frame(true, n=1500), CURVE)
    assert m.elite and report["elite"]["kept"] and abs(m.b[-1] - 2.0) < 0.5


def test_elite_term_needs_a_player_to_measure_it(monkeypatch):
    fr = _rest_frame(_model(**TRUE))
    fr["last_avg"] = fr["last_avg"].clip(upper=94.0)
    monkeypatch.setattr(between, "_held_out_error", lambda frame, g, elite, curve: 0.0 if elite else 1.0)
    m, report = choose_between(fr, CURVE)
    assert not m.elite and not report["elite"]["kept"] and report["elite"]["se"] == 0.0
    assert report["elite"]["players"] == 0


def test_elite_term_needs_enough_players():
    # a large true effect, carried by 3 elite veterans only
    true = BetweenSeason((*_model(**TRUE).b, 5.0), 6.0, CURVE)
    fr = _rest_frame(_model(**TRUE))
    fr["last_avg"] = fr["last_avg"].clip(upper=94.0)
    vets = fr["player_id"].isin(["2015-0", "2016-0", "2017-0"])
    fr.loc[vets, ["age", "last_avg", "earlier_avg", "proj_avg", "projected"]] = [34.0, 110.0, 110.0, 100.0, 100.0]
    fr.loc[vets, "actual"] = 100.0 * true.for_players(fr[vets])
    m, report = choose_between(fr, CURVE)
    elite, g = report["elite"], report["fade_games"]
    assert report["grid"][f"{g}/elite"] < report["grid"][f"{g}/plain"]     # the other conditions would keep it
    assert abs(elite["coefficient"]) >= 2 * elite["se"] > 0
    assert elite["players"] == 3 and not elite["kept"] and not m.elite


def test_fit_weights_rows_by_rest_games():
    fr = _rest_frame(_model(**TRUE))
    fr["rest_games"] = np.random.default_rng(5).integers(1, 23, len(fr))
    m, _ = fit_between(fr, 6.0, False, CURVE)
    pre = fr[fr["after_round"] < 0]
    shift = pre["proj_avg"] * (CURVE.for_players(pre) - 1)
    assert np.average(m.correction(pre), weights=pre["rest_games"]) == pytest.approx(
        np.average(shift, weights=pre["rest_games"]))
    equal, _ = fit_between(fr.assign(rest_games=12), 6.0, False, CURVE)
    assert not np.allclose(m.b, equal.b)


def test_least_squares_errors_are_clustered_by_player():
    rng = np.random.default_rng(0)
    x = np.column_stack([np.ones(40), rng.normal(size=40)])
    y, w, players = x @ [1.0, 2.0] + rng.normal(size=40), rng.uniform(1, 3, 40), np.arange(40)
    b, se = between._least_squares(x, y, w, players)
    twice = np.tile(x, (2, 1)), np.tile(y, 2), np.tile(w, 2)
    b2, se2 = between._least_squares(*twice, np.tile(players, 2))
    np.testing.assert_allclose(b2, b)
    np.testing.assert_allclose(se2, se)
    assert (between._least_squares(*twice, np.arange(80))[1] < 0.8 * se).all()     # as if 80 players: too sure


def test_clustered_diff_counts_a_repeated_player_once():
    actual, base = np.zeros(4), np.full(4, 5.0)
    one, se_one = clustered_diff([4.0, 3.0], base[:2], actual[:2], ["a", "b"])
    two, se_two = clustered_diff([4.0, 4.0, 3.0, 3.0], base, actual, ["a", "a", "b", "b"])
    assert one == two == -1.5 and se_two == pytest.approx(se_one)


GATE = (2019, 2020, 2021)


def test_gate_passes_a_real_effect_and_fails_noise():
    m, _ = fit_between(_rest_frame(_model(**TRUE)), 6.0, False, CURVE)
    passed, report = gate_between(m, _rest_frame(_model(**TRUE), GATE, seed=1))
    assert passed and report["early"]["diff"] < 0
    flat = _rest_frame(CURVE, seed=2)
    passed, report = gate_between(fit_between(flat, 6.0, False, CURVE)[0], _rest_frame(CURVE, GATE, seed=3))
    assert not passed and not report["checks"]["early"]


def test_gate_fails_when_the_top_is_more_over_projected():
    # right about nearly everyone, but the truth for those above 100 is 5 under the age curve and the correction's
    # extra 0.2 points per point above 80 lifts them further: only the pre-season top 20 check can block it
    fr = _rest_frame(_model(**TRUE), GATE, seed=1)
    m, _ = fit_between(_rest_frame(_model(**TRUE)), 6.0, False, CURVE)
    top = fr["last_avg"] > 100
    fr.loc[top, "actual"] = fr.loc[top, "projected"] * CURVE.for_players(fr[top]) - 5
    b = list(m.b)
    b[TERMS.index("level")] += 0.2
    passed, report = gate_between(BetweenSeason(tuple(b), 6.0, CURVE), fr)
    assert report["checks"] == {"early": True, "late": True, "top": False} and not passed


def test_gate_fails_when_only_later_rounds_are_worse():
    m, _ = fit_between(_rest_frame(_model(**TRUE)), 6.0, False, CURVE)
    fr = _rest_frame(_model(**TRUE), GATE, seed=1)
    late = fr["after_round"] >= 7
    fr.loc[late, "actual"] = fr.loc[late, "projected"] * CURVE.for_players(fr[late])
    passed, report = gate_between(m, fr)
    assert report["checks"] == {"early": True, "late": False, "top": True} and not passed


def test_breakdown_groups():
    fr = _rest_frame(_model(**TRUE))
    out = breakdown(_model(**TRUE), fr)
    assert out["all"]["rows"] == (eligible(fr) & (fr["after_round"] < 0)).sum()
    assert out["all"]["mae"] < out["all"]["mae_curve"]
    assert {"elite, 30+", "breakout, 24+", "one season, under 24"} <= set(out)
