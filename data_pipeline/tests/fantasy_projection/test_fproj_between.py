import json

import numpy as np
import pandas as pd
import pytest

import fit_fantasy_between as script
from fantasy_projection import between
from fantasy_projection.aging import AgeCurve
from fantasy_projection.between import (PARTS, BetweenSeason, add_season_features, choose_parts, clustered_diff,
                                        eligible, fit_between, gate_part, season_features, walk_forward)
from fantasy_projection.calibration import Calibration, adjustment, load, load_between, save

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


LAST = BetweenSeason(("last",), 0.0, (0.5,), CURVE)                  # + 0.5 x (100 - 80) = 10 points
ALL = BetweenSeason(tuple(PARTS), 0.5, (0.5, 0.25, 1.5, -1.0), CURVE)


def test_correction_sits_inside_the_age_curve_and_fades():
    curve = CURVE.multiplier(30.0)
    assert LAST.for_players(_players())[0] == pytest.approx(curve * 90 / 80)
    assert LAST.for_players(_players(games_so_far=[12]))[0] == pytest.approx(curve * 85 / 80)
    assert LAST.for_players(_players(games_so_far=[10 ** 9]))[0] == pytest.approx(curve)
    assert BetweenSeason((), 0.0, (), CURVE).for_players(_players())[0] == curve


def test_who_keeps_the_age_curve():
    for cols in ({"last_games": [9]}, {"proj_avg": [np.nan]}, {"proj_avg": [0.0]},
                 {"last_games": [0], "last_avg": [np.nan], "earlier_avg": [np.nan]}):
        assert LAST.for_players(_players(**cols))[0] == CURVE.multiplier(30.0)
    assert LAST.for_players(_players(age=[np.nan]))[0] == pytest.approx(90 / 80)      # read as 25


def test_limits():
    for const, limit in ((500.0, 1.33), (-500.0, 0.75)):
        m = BetweenSeason(("last",), const, (0.0,), CURVE)
        assert m.for_players(_players())[0] == pytest.approx(limit * CURVE.multiplier(30.0))


def test_each_part():
    young = _players(age=[21.0], last_avg=[90.0], earlier_avg=[70.0], one_season=[True])
    for part, b, points in (("last", (1.0,), 10), ("earlier", (1.0,), -20), ("youth", (1.0, 0.0), 3),
                            ("youth", (0.0, 1.0), 3)):
        assert BetweenSeason((part,), 0.0, b).correction(young)[0] == pytest.approx(points), part
    old = _players(age=[30.0], one_season=[True])
    assert BetweenSeason(("youth",), 0.0, (1.0, 1.0)).correction(old)[0] == 0.0


def test_adjustment_reads_old_files_and_the_adopted_correction(tmp_path):
    cal = Calibration(None, 0.1, CURVE, "t")
    assert adjustment(cal) is CURVE
    del cal.__dict__["between"]                                      # a joblib file from before it existed
    assert adjustment(cal) is CURVE
    cal.between = LAST
    assert adjustment(cal) is LAST
    assert load_between("live", CURVE, tmp_path / "none.joblib") is None


def _rest_frame(true, seasons, n=300, seed=0, noise=6.0):
    """n players a season, each at pre-season, round 4 and round 10; the truth is `true`'s projection plus noise."""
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
    fr = _rest_frame(ALL, (2016, 2017, 2018), n=2000)
    m, se = fit_between(fr, PARTS, CURVE)
    np.testing.assert_allclose(m.b, ALL.b, atol=0.3)
    assert abs(m.b[0] - 0.5) < 0.1 and len(se) == 4 and (se > 0).all()
    pre = fr[fr["after_round"] < 0]
    assert np.average(m.correction(pre), weights=CURVE.for_players(pre)) == pytest.approx(0, abs=1e-9)


def test_fit_reads_2020_in_normal_length_points():
    fr = _rest_frame(ALL, (2018,))
    short = fr.assign(season=2020, projected=fr["projected"] * 0.8, actual=fr["actual"] * 0.8)
    np.testing.assert_allclose(fit_between(short, PARTS, CURVE)[0].b, fit_between(fr, PARTS, CURVE)[0].b)


def test_a_season_is_projected_from_earlier_seasons_only():
    fr = _rest_frame(LAST, (2015, 2016, 2017, 2018, 2019))
    before, fits = walk_forward(fr, ("last",), (2018,))
    changed = fr.copy()
    changed.loc[changed["season"] >= 2018, "actual"] = 1.0
    after, _ = walk_forward(changed, ("last",), (2018,))
    pd.testing.assert_series_equal(before, after)
    assert fits[0]["trained_on"] == [2015, 2016, 2017] and set(fr.loc[before.index, "season"]) == {2018}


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


ALL_SEASONS = tuple(range(2015, 2027))


def test_real_parts_are_kept_in_order_and_noise_is_not():
    # a one-season youngster's lift: the refitted age curve would take up one shared by every under-24
    true = BetweenSeason(("last", "youth"), 0.0, (0.5, 0.0, 4.0), CURVE)
    kept, results = choose_parts(_rest_frame(true, ALL_SEASONS))
    assert kept == ("last", "youth")
    assert [(r["part"], r["with"], r["kept"]) for r in results] == [
        ("last", [], True), ("earlier", ["last"], False), ("youth", ["last"], True)]     # not with the dropped part
    assert results[0]["groups"]["all"]["mae"] < results[0]["groups"]["all"]["mae_curve"]
    assert "30+, averaged 90+" in results[0]["groups"]
    json.dumps(results)
    assert choose_parts(_rest_frame(CURVE, ALL_SEASONS, seed=2))[0] == ()


def _marks(better):
    """gate_part on 2018-2026 rows whose candidate misses by 5 - better(rows) where the base misses by 5."""
    fr = _rest_frame(CURVE, tuple(range(2018, 2027)))
    fr["projected"], jitter = fr["actual"] + 5.0, np.random.default_rng(1).normal(0, 0.1, len(fr))
    return gate_part(fr, fr["projected"], fr["projected"] - better(fr) + jitter)


def test_each_pass_mark_can_fail_alone():
    ones = pd.Series(1.0, index=range(10 ** 5))
    assert _marks(lambda f: ones.loc[f.index])[0]
    early = lambda f: f["after_round"] < 7                                                # noqa: E731
    cases = {"late": lambda f: ones.loc[f.index].where(early(f), -1.0),
             "both_halves": lambda f: ones.loc[f.index].where(f["season"] >= 2022, -0.2),
             "top": lambda f: ones.loc[f.index].where(f["actual"] < 98, -1.0)}
    for name, better in cases.items():
        passed, marks = _marks(better)
        assert not passed and [k for k, v in marks["checks"].items() if not v] == [name]
    assert not _marks(lambda f: 0.0 * ones.loc[f.index])[1]["checks"]["early"]


def test_gate_scores_only_players_the_correction_applies_to():
    fr = _rest_frame(CURVE, tuple(range(2018, 2027)))
    fr.loc[fr.index % 2 == 0, "last_games"] = 5
    marks = gate_part(fr, fr["projected"], fr["projected"])[1]
    assert marks["early"]["rows"] == (eligible(fr) & (fr["after_round"] < 7)).sum() < len(fr) / 2


def test_round_6_is_early_and_round_7_late():
    fr = _rest_frame(CURVE, tuple(range(2018, 2027)))
    fr["after_round"] = fr["after_round"].map({-1: -1, 4: 6, 10: 7})
    marks = gate_part(fr, fr["projected"], fr["projected"])[1]
    assert marks["early"]["rows"] == 2 * marks["late"]["rows"] == 2 * (fr["after_round"] == 7).sum()


def test_the_script_projects_a_season_with_a_model_trained_before_it(monkeypatch):
    seen = {}
    monkeypatch.setattr(script, "fit_before", lambda model, features, season: ("model before", season))
    monkeypatch.setattr(script, "_records", lambda model, *a: seen.update(model=model, seasons=a[4]) or "records")
    monkeypatch.setattr(script, "rest_frame", lambda records: records)
    cal = Calibration(None, 0.1, CURVE, "t")
    assert script.season_frame(2019, "m", "f", cal, None, None, None, None, None, None) == "records"
    assert seen == {"model": ("model before", 2019), "seasons": (2019,)}


def test_the_script_refuses_a_second_run(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(script, "REPORT_PATH", tmp_path / "done.json")
    (tmp_path / "done.json").write_text("{}")
    monkeypatch.setattr(script, "connect", lambda: pytest.fail("read the database"))
    assert script.main() == 1 and "has been run" in capsys.readouterr().err


def test_adopting_switches_on_both_files_and_the_replay_never_saw_2022(tmp_path, monkeypatch):
    curves = {"FIT_PATH": CURVE, "LIVE_PATH": AgeCurve(0.002, -0.001)}
    for name, curve in curves.items():
        monkeypatch.setattr(script, name, tmp_path / name)
        save(Calibration(None, 0.12, curve, name, tau=2.5), tmp_path / name)
    monkeypatch.setattr(script, "BETWEEN_PATH", tmp_path / "between")
    monkeypatch.setattr(script, "load_between", lambda k, c: load_between(k, c, tmp_path / "between"))
    frame = _rest_frame(LAST, ALL_SEASONS)
    script.adopt(("last",), frame)
    fit, live = load(tmp_path / "FIT_PATH"), load(tmp_path / "LIVE_PATH")
    assert fit.between == fit_between(frame[frame["season"] <= 2021], ("last",), CURVE)[0]
    assert live.between == fit_between(frame, ("last",), curves["LIVE_PATH"])[0]
    assert adjustment(live) is live.between and (live.sigma, live.tau) == (0.12, 2.5)
