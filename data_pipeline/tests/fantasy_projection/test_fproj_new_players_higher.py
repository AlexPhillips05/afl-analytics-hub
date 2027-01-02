"""The one-off test of the higher of the pull and the boost for a new player just picked."""
import numpy as np
import pandas as pd

import fit_fantasy_new_players_higher as script
from fantasy_projection.availability import as_of_points, club_games
from tests.fantasy_projection.test_fproj_new_players_picked import SEASON, season  # noqa: F401 (a fixture)


def _gate_rows(n=48000):
    """A quarter are new players just picked, who `new` raises to how often they play; a quarter are other new players."""
    rng, i = np.random.default_rng(0), np.arange(n)
    is_new, picked = i % 2 == 0, i % 4 == 0
    true = np.where(picked, 0.8, 0.4)
    return pd.DataFrame({"player_id": [f"p{k % 400}" for k in i], "season": 2022 + i % 5, "as_of": i // 400,
                         "is_new": is_new, "picked": picked, "old": np.where(picked, 0.6, 0.4), "new": true,
                         "played": (rng.random(n) < true).astype(float)})


def _checks(rows):
    result = script.gate(rows)
    assert result["passed"] is all(result["checks"].values())
    return result["checks"]


def _failed(rows):
    return {name for name, holds in _checks(rows).items() if not holds}


def test_the_gate_passes_when_every_mark_holds():
    rows = _gate_rows()
    result = script.gate(rows)
    assert result["passed"] and set(result["checks"]) == {"better", "closer", "games_left", "everyone"}
    assert result["raised"]["rows"] == rows["picked"].sum() and result["raised"]["players"] == 100
    assert set(result["per_season"]) == set(range(2022, 2027))


def test_only_picked_players_it_raises_count_as_raised():
    rows = _gate_rows()
    at = np.flatnonzero(rows["picked"])[:10]
    rows.loc[at, "new"] = 0.59          # the club's fill can lower him a little
    assert script.gate(rows)["raised"]["rows"] == rows["picked"].sum() - 10


def test_no_clear_gain_in_log_loss_fails():
    rows = _gate_rows()
    at = np.flatnonzero(rows["picked"])
    rows.loc[at, "played"] = (np.arange(len(at)) * 71 % 100 < 71).astype(float)       # between old and new
    assert _failed(rows) == {"better"}


def test_a_mean_further_from_how_often_they_played_fails():
    rows = _gate_rows()
    picked, played = rows["picked"], rows["played"]
    rows.loc[picked, "new"] = np.where(played[picked] == 1, 0.999, 0.7999)      # better each way, but far too high
    rows.loc[picked, "old"] = 0.79
    assert _failed(rows) == {"closer"}


def test_a_worse_games_left_error_fails():
    rows = _gate_rows()
    rows.loc[rows["picked"], "old"] = 0.7
    rows.loc[rows["is_new"] & ~rows["picked"], "new"] = 0.95
    rows.loc[~rows["is_new"], "old"] = 0.001      # the others gain enough for everyone to be no worse
    assert _failed(rows) == {"games_left"}


def test_everyone_worse_fails():
    rows = _gate_rows()
    rows.loc[~rows["is_new"], "new"] = 0.05
    assert _failed(rows) == {"everyone"}


def test_past_rows_hold_both_rules(season):  # noqa: F811
    games, lists, dob, cal, new, _ = season
    rows = script.point_rows(SEASON, games, lists, dob, cal.availability, new)
    listed = lists[lists["season"] == SEASON]["player_id"].nunique()
    assert len(rows) == listed * sum(range(1, 11)) and rows["as_of"].nunique() == len(
        as_of_points(club_games(games), SEASON))
    assert (rows["new"] >= rows["old"] - 1e-9)[rows["player_id"] == "N"].all()
    assert set(rows.loc[rows["is_new"], "player_id"]) == {"N"}


def test_a_mistyped_flag_or_a_second_run_is_refused(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(script.sys, "argv", ["x", "--chek"])
    assert script.main() == 1
    done = tmp_path / "done.json"
    done.write_text("{}")
    monkeypatch.setattr(script, "REPORT_PATH", done)
    monkeypatch.setattr(script.sys, "argv", ["x"])
    assert script.main() == 1 and "has been run" in capsys.readouterr().err
