import dataclasses
import json

import numpy as np
import pandas as pd
import pytest

import train_scores_rain as script
from layer2.splits import DEV_LAST, VALIDATION_SEASONS, scored_rows
from offdef.config import OffDefConfig
from scores.artifact import ScoreSettings, ScoresModel, load, save
from scores.totals import SHORT_SEASONS, Totals, TotalsFit
from test_scores_totals import league

FIT = TotalsFit(OffDefConfig(season_scale=SHORT_SEASONS), 0.9, 100.0, ())


def totals_report(matches) -> dict:
    """What train_scores.py would have stored had every fold chosen FIT (through JSON, as the real file is)."""
    f = Totals(FIT, matches).frame
    error = (f["total"] - f["actual"]).abs()
    row = {"b": FIT.b, "naive_half_life": 100.0, "config": vars(FIT.config)}
    cv = pd.concat([error[scored_rows(f, s, s)] for s in VALIDATION_SEASONS])
    hold = error[scored_rows(f, DEV_LAST + 1, 2024)]
    return json.loads(json.dumps({
        "fits": {str(e): row for e in [s - 1 for s in VALIDATION_SEASONS] + [DEV_LAST]},
        "totals_cv": {"games": len(cv), "a": float(cv.mean())},
        "totals_holdout": {"games": len(hold), "a": float(hold.mean())},
        "live": {"totals": {"b": FIT.b, "config": vars(FIT.config)}}}))


def wet_league(goals_lost: int, last_wet: int = 2024):
    """The made-up league with a quarter of its games from 2012 wet, each side losing `goals_lost` goals in those."""
    rng = np.random.default_rng(3)
    matches, rain = [], {}
    for m in league(2008, 2024):
        if m.season >= 2012:
            wet = rng.random() < 0.25
            rain[m.match_id] = 9.0 if wet else 0.0
            if wet and m.season <= last_wet:
                m = dataclasses.replace(m, home_goals=max(0, m.home_goals - goals_lost),
                                        away_goals=max(0, m.away_goals - goals_lost))
        matches.append(m)
    return matches, pd.Series(rain)


def test_real_rain_passes_and_is_saved_before_the_holdout():
    matches, rain = wet_league(4)
    saved = []
    report = script.evaluate(matches, rain, totals_report(matches), saved.append)
    assert len(saved) == 1 and "holdout" not in saved[0] and saved[0]["totals_looks"] == 1
    assert report["cv_pass"] and report["adopted"] and report["totals_looks"] == 2
    assert report["cuts"]["live"]["wet"] > 0.05 and report["cuts"]["backtest"]["wet"] > 0.05
    assert report["holdout"]["placebo_dry"]["diff"] > 0
    json.dumps(report)


def test_rain_that_does_nothing_fails_without_a_look():
    matches, rain = wet_league(0)
    report = script.evaluate(matches, rain, totals_report(matches), lambda cv: None)
    assert not report["adopted"] and "holdout" not in report and report["totals_looks"] == 1


def test_an_effect_that_stops_after_2021_is_not_adopted():
    matches, rain = wet_league(4, last_wet=2021)
    report = script.evaluate(matches, rain, totals_report(matches), lambda cv: None)
    assert report["cv_pass"] and report["totals_looks"] == 2 and not report["adopted"]


def test_later_games_never_reach_an_earlier_fold():
    matches, rain = wet_league(4)
    changed = [dataclasses.replace(m, home_goals=m.home_goals + 9) if m.season >= 2016 else m for m in matches]
    a = script.evaluate(matches, rain, totals_report(matches), lambda cv: None)["cuts"]
    b = script.evaluate(changed, rain, totals_report(changed), lambda cv: None)["cuts"]
    assert [a[s] for s in ("2014", "2015", "2016")] == [b[s] for s in ("2014", "2015", "2016")]


def test_stops_before_testing_when_the_base_totals_differ():
    matches, rain = wet_league(4)
    stored = totals_report(matches)
    stored["totals_cv"]["a"] += 0.01
    saved = []
    with pytest.raises(script.BaseMismatch):
        script.evaluate(matches, rain, stored, saved.append)
    assert saved == []


def test_save_model_needs_an_adopted_result(tmp_path, monkeypatch):
    settings = ScoreSettings(FIT, False, 43.0, None)
    monkeypatch.setattr(script, "REPORT_PATH", tmp_path / "r.json")
    monkeypatch.setattr(script, "MODEL_PATH", tmp_path / "m.joblib")
    save(ScoresModel(settings, dataclasses.replace(settings), (2010, 2026)), script.MODEL_PATH)
    cuts = {"live": {"wet": 0.07, "very_wet": 0.08}, "backtest": {"wet": 0.06, "very_wet": 0.09}}
    script.REPORT_PATH.write_text(json.dumps({"adopted": False, "cuts": cuts}))
    assert script.main(["--save-model"]) == 1 and load(script.MODEL_PATH).live.rain is None
    script.REPORT_PATH.write_text(json.dumps({"adopted": True, "cuts": cuts}))
    assert script.main(["--save-model"]) == 0
    model = load(script.MODEL_PATH)
    assert (model.live.rain, model.backtest.rain) == (cuts["live"], cuts["backtest"])


def test_refuses_to_run_twice(tmp_path, monkeypatch, capsys):
    report = tmp_path / "scores_rain.json"
    report.write_text("{}")
    monkeypatch.setattr(script, "REPORT_PATH", report)
    assert script.main([]) == 1
    assert "already" in capsys.readouterr().err
