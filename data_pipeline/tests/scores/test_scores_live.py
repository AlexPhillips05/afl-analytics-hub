import dataclasses

import pytest

from offdef.config import OffDefConfig
from predictions.build import make_prediction
from scores.artifact import ScoreSettings, ScoresModel, save
from scores.live import ScoreFiller, add_scores, rain_or_none
from scores.totals import Totals, TotalsFit
from test_scores_totals import league

FIT = TotalsFit(OffDefConfig(), 0.8, 400.0, ())
BOTH = ScoreSettings(FIT, False, 43.0, None)
PRE = {"home_rating": 1500.0, "away_rating": 1500.0, "home_vai": 0.0, "away_vai": 0.0, "expected_home_win_prob": 0.6}
TIP = make_prediction("F1", "live", "v", "Carlton", "Sydney", PRE, 8.0)


def test_upcoming_and_played_values():
    m = league()
    filler = ScoreFiller(BOTH, m)
    total, spread = filler.upcoming("Carlton", "Sydney", "M.C.G.", 2017)
    assert total == pytest.approx(Totals(FIT, m).predict("Carlton", "Sydney", "M.C.G.", 2017)) and spread == 43.0
    frame = Totals(FIT, m).frame
    assert filler.played()[m[50].match_id] == (pytest.approx(frame["total"].iloc[50]), 43.0)


def test_a_range_without_totals_and_a_scaled_range():
    assert ScoreFiller(ScoreSettings(None, False, 43.0, None), []).upcoming("Carlton", "Sydney", None, 2017) == (None, 43.0)
    total, spread = ScoreFiller(ScoreSettings(FIT, False, None, 0.25), league()).upcoming("Carlton", "Sydney", None, 2017)
    assert spread == pytest.approx(0.25 * total)


def test_tips_survive_a_missing_file_and_a_failure(tmp_path, capsys):
    path = tmp_path / "scores_model.joblib"
    assert add_scores([TIP], lambda m: [(170.0, 43.0, None)], path) == [TIP]
    assert "WARNING" in capsys.readouterr().err
    save(ScoresModel(BOTH, BOTH, (2010, 2026)), path)
    assert add_scores([TIP], lambda m: [], path) == [TIP]                      # wrong length
    (done,) = add_scores([TIP], lambda m: [(170.0, 43.0, 12.0)], path)
    assert (done.pred_total, done.margin_spread, done.rain_points) == (170.0, 43.0, 12.0)
    assert (done.pred_home_margin, done.home_win_prob, done.tip_team) == (8.0, 0.6, "Carlton")      # rain or not


def test_rain_cuts_the_total_by_band_and_leaves_the_range():
    f = ScoreFiller(dataclasses.replace(BOTH, rain={"wet": 0.1, "very_wet": 0.2}), league())
    assert f.with_rain((200.0, 43.0), 5.0) == (pytest.approx(180.0), 43.0, pytest.approx(20.0))
    assert f.with_rain((200.0, 43.0), 15.0) == (pytest.approx(160.0), 43.0, pytest.approx(40.0))
    for dry in (4.9, None, float("nan")):
        assert f.with_rain((200.0, 43.0), dry) == (200.0, 43.0, None)
    assert f.with_rain((None, 43.0), 9.0) == (None, 43.0, None)


def test_a_model_saved_before_rain_makes_no_cut():
    old = ScoreSettings.__new__(ScoreSettings)          # as unpickled: no `rain` in its state
    old.__dict__.update(totals=FIT, ground=False, half_width=43.0, width_per_total=None)
    assert ScoreFiller(old, league()).with_rain((200.0, 43.0), 20.0) == (200.0, 43.0, None)


def test_unreadable_weather_gives_no_rain_and_a_warning(capsys):
    def broken():
        raise RuntimeError("no table")
    assert rain_or_none(broken) == {} and "without rain" in capsys.readouterr().err
    assert rain_or_none(lambda: {"F1": 9.0}) == {"F1": 9.0}
