import json

import numpy as np
import pandas as pd
import pytest

import train_scores as script
from lineups.model import LineupModel, LineupSettings
from lineups.values import ValueSettings
from scores.artifact import load, save
from scores.totals import Totals
from test_scores_totals import SMALL, league

LINEUP = LineupModel(settings=LineupSettings(ValueSettings(), 8.0), replacement=5.0, beta=5.0, points_per_unit=0.6,
                     holdout_beta=5.0, adopted=True, trained_seasons=(2013, 2024))


@pytest.fixture(scope="module")
def data():
    rng = np.random.default_rng(5)
    matches = league(2008, 2024)
    games = pd.DataFrame([{"match_id": m.match_id, "season": m.season, "date": m.date, "team": t, "player_id": f"{t}{i}",
                           "position": "C", "rating_points": float(rng.normal(10, 3))}
                          for m in matches if m.season >= 2012 for t in (m.home_team, m.away_team) for i in range(2)])
    return matches, games


def run(data, saved):
    return script.evaluate(*data, LINEUP, saved.append, grids=SMALL, workers=1)


def test_real_club_differences_pass_and_the_model_is_usable(data, monkeypatch, tmp_path):
    monkeypatch.setattr(script, "COVERAGE_PASS", (0.5, 1.0))
    saved = []
    report, model = run(data, saved)
    assert len(saved) == 1 and "totals_holdout" not in saved[0] and "range_holdout" not in saved[0]
    assert report["totals_adopted"] and report["range_adopted"] and report["totals_looks"] == 1
    json.dumps(report)
    save(model, tmp_path / "m.joblib")
    live = load(tmp_path / "m.joblib").live
    high = Totals(live.totals, data[0]).predict("Carlton", "Sydney", "M.C.G.", 2025)
    low = Totals(live.totals, data[0]).predict("West Coast", "Brisbane Lions", "Subiaco", 2025)
    assert high > low
    assert (live.half_width or live.width_per_total) > 0


def test_a_failed_total_is_never_scored_on_the_holdout(data, monkeypatch):
    real = script.paired
    monkeypatch.setattr(script, "paired", lambda a, b: {**real(a, b), "pass": False})
    monkeypatch.setattr(script, "COVERAGE_PASS", (0.5, 1.0))
    report, model = run(data, [])
    assert "totals_holdout" not in report and report["totals_looks"] == 0
    assert model.live.totals is None and model.live.half_width > 0      # the range can still ship


def test_nothing_passing_saves_no_model(data, monkeypatch):
    real = script.paired
    monkeypatch.setattr(script, "paired", lambda a, b: {**real(a, b), "pass": False})
    monkeypatch.setattr(script, "COVERAGE_PASS", (2.0, 3.0))
    assert run(data, [])[1] is None


def test_refuses_to_run_twice(tmp_path, monkeypatch, capsys):
    report = tmp_path / "scores.json"
    report.write_text("{}")
    monkeypatch.setattr(script, "REPORT_PATH", report)
    assert script.main() == 1
    assert "already" in capsys.readouterr().err
