"""The one-off test of the chance of playing for a new player who has just been picked."""
import numpy as np
import pandas as pd
import pytest

import fit_fantasy_new_players_picked as script
from fantasy_projection.availability import (AvailabilityModel, _estimator, as_of_points, club_games, design,
                                             training_frame)
from fantasy_projection.calibration import Calibration
from fantasy_projection.injury_effect import InjuryTable
from fantasy_projection.new_players import (NewPlayers, Settings, blend_chance, new_player_chance,
                                           with_shares)
from tests.fantasy_projection.test_fproj_availability import _with_a_debutant, _world

SEASON = 2024


def test_ties_go_to_the_smaller_boost():
    assert script.smallest_best({0.0: 0.6000, 0.3: 0.5002, 0.6: 0.5000, 0.9: 0.5100}) == 0.3
    assert script.smallest_best({0.0: 0.6000, 0.3: 0.5003, 0.6: 0.5000, 0.9: 0.5100}) == 0.6


def _gate_rows(n=48000):
    """Half the players are new, half of their points are just after a game; `new` is the truth for those."""
    rng, i = np.random.default_rng(0), np.arange(n)
    is_new, picked = i % 2 == 0, i % 4 == 0
    true = np.where(picked, 0.8, 0.4)
    return pd.DataFrame({"player_id": [f"p{k % 400}" for k in i], "season": 2022 + i % 5, "as_of": i // 400,
                         "h": 1 + i // 400 % 16, "is_new": is_new, "picked": picked, "season_games": 1 + i // 4 % 9,
                         "old": np.where(picked, 0.6, 0.4), "new": true,
                         "played": (rng.random(n) < true).astype(float)})


def test_the_gate_passes_when_every_mark_holds():
    result = script.gate(_gate_rows())
    assert result["passed"] and set(result["checks"]) == {"better", "calibrated", "everyone", "games_left"}
    assert [c["h"] for c in result["cells"]] == [1, 2, 3, 4]
    assert set(result["per_season"]) == set(range(2022, 2027))


def test_each_mark_can_fail_on_its_own():
    rows = _gate_rows()
    h, picked, new = (rows[c].to_numpy() for c in ("h", "picked", "new"))

    def checks(frame):
        result = script.gate(frame)
        assert result["passed"] is all(result["checks"].values())
        return result["checks"]
    assert not checks(rows.assign(old=rows["new"]))["better"]                       # no better than now
    for at, holds in ((1, False), (4, False), (5, True)):                          # 5+ games ahead isn't a mark
        assert checks(rows.assign(new=new + 0.1 * (picked & (h == at))))["calibrated"] is holds
    assert not checks(rows[h != 3])["calibrated"]                                   # a missing cell can't pass unseen
    others = checks(rows.assign(new=np.where(~picked, 0.15, new)))
    assert others["better"] and others["calibrated"] and not others["everyone"]
    # Games 7+ ahead are in no log-loss mark, but they are in the games left.
    far = checks(rows.assign(new=np.where(picked & (h > 6), 0.01, new)))
    assert far["better"] and far["everyone"] and not far["games_left"]


def test_games_left_error_is_per_new_player_and_point():
    rows = pd.DataFrame({"season": 2022, "as_of": [1, 1, 2, 1], "player_id": ["a", "a", "a", "b"],
                         "is_new": [True, True, True, False], "old": [0.5, 0.5, 0.5, 0.0], "new": [0.9, 0.9, 0.5, 1.0],
                         "played": [1.0, 1.0, 0.0, 0.0]})
    out = script.games_left(rows)
    assert (out["old_miss"], out["new_miss"], out["diff"]) == pytest.approx((0.75, 0.35, -0.4))


def test_reported_tables():
    rows = pd.DataFrame({"season_games": [1, 2, 3, 7, 12, 1], "h": [1, 1, 1, 1, 1, 2], "picked": True, "old": 0.5,
                         "new": 0.6, "played": [1.0, 0.0, 1.0, 1.0, 1.0, 1.0]})
    assert [(t["games"], t["rows"], t["actual"]) for t in script.by_games(rows)] == [("1", 1, 1.0), ("2-3", 2, 0.5),
                                                                                       ("7+", 2, 1.0)]
    sheet = pd.DataFrame({"h": [2, 2, 5], "before": [0.4, 0.6, 0.1], "after_now": 0.5, "after": [0.7, 0.9, 0.9],
                          "played": [1.0, 0.0, 1.0]})
    assert [(t["h"], t["rows"]) for t in script.sheet_table(sheet)] == [(2, 2)]
    assert script.sheet_table(sheet)[0]["after"] == pytest.approx(0.8)


@pytest.fixture(scope="module")
def season():
    games, lists, dob = _with_a_debutant()
    fit = training_frame(*_world(), [2022, 2023], 4.0)
    model = AvailabilityModel(4.0, _estimator().fit(design(fit, "v4"), fit["played"]), "v4", True)
    new = NewPlayers(pd.DataFrame({"average": [50.0], "share": [0.2]}, index=["N"]), Settings(k_share=2.0))
    reports = pd.DataFrame({"season": [], "player_id": [], "team": [], "kind": [], "weeks_lo": [], "weeks_hi": [],
                            "updated_date": pd.to_datetime([])})
    cal = Calibration(model, 0.0, None, "t", injury_table=InjuryTable({"season": 0.0}))
    return games, lists, dob, cal, new, reports


def test_past_rows_hold_every_remaining_game_and_who_played(season):
    games, lists, dob, cal, new, _ = season
    rows = script.point_rows(SEASON, games, lists, dob, cal.availability, new, (0.0, 0.9))
    points = as_of_points(club_games(games), SEASON)
    listed = lists[lists["season"] == SEASON]["player_id"].nunique()
    # Ten rounds: ten games left pre-season down to one before the last.
    assert len(rows) == listed * sum(range(1, 11)) and rows["as_of"].nunique() == len(points) == 10
    played = set(zip(games["game_key"], games["player_id"]))
    assert (rows["played"] == [float(k in played) for k in zip(rows["game_key"], rows["player_id"])]).all()
    assert set(rows.loc[rows["is_new"], "player_id"]) == {"N"}
    n = rows[(rows["player_id"] == "N") & (rows["h"] == 1)].sort_values("as_of")
    # Picked after Rounds 6 to 9, by games so far; not before his debut.
    assert n.loc[n["picked"], "season_games"].tolist() == [1, 2, 3, 4]
    quiet = rows[rows["as_of"] < n.loc[n["picked"], "as_of"].min()]
    np.testing.assert_array_equal(quiet["old"], quiet["boost_0.9"])                 # no one picked: nothing moves
    at = n[n["picked"]]
    assert (at["boost_0.9"] > at["boost_0.0"]).all() and (at["boost_0.0"] > at["old"]).all()


def test_sheet_rows_are_new_players_named(season):
    games, lists, dob, cal, new, reports = season
    out = script.sheet_rows(SEASON, games, lists, dob, cal, reports, new, 0.9)
    assert set(out["player_id"]) == {"N"} and set(out["h"]) <= {2, 3, 4, 5, 6}
    assert out["sheet_round"].min() == 6 and (out["after"] > out["after_now"]).all()


def test_a_mistyped_flag_or_a_second_run_is_refused(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(script.sys, "argv", ["x", "--chek"])
    assert script.main() == 1
    done = tmp_path / "done.json"
    done.write_text("{}")
    monkeypatch.setattr(script, "REPORT_PATH", done)
    monkeypatch.setattr(script.sys, "argv", ["x"])
    assert script.main() == 1 and "has been run" in capsys.readouterr().err


def _picked(share, higher):
    return pd.DataFrame({"new_share": [share], "new_k": [2.0], "new_boost": [0.9], "new_higher": [higher],
                         "missed": [0], "season_games": [1], "club_played": [1], "h": [4]})


def test_a_high_picks_pull_counts_when_it_is_more_than_the_boost():
    pulled = blend_chance([0.5], [0.9], [1], 2.0)[0]
    assert new_player_chance([0.5], _picked(0.9, True))[0] == pytest.approx(pulled)
    assert new_player_chance([0.5], _picked(0.9, False))[0] < pulled


def test_a_low_share_never_takes_the_boost_away():
    assert new_player_chance([0.5], _picked(0.1, True))[0] == new_player_chance([0.5], _picked(0.1, False))[0]


def test_an_older_file_has_it_off():
    old = Settings(picked_boost=0.9)
    object.__delattr__(old, "picked_higher")
    rows = pd.DataFrame({"average": [60.0], "share": [0.9]}, index=["a"])
    assert not with_shares(pd.DataFrame({"player_id": ["a"]}), NewPlayers(rows, old))["new_higher"].any()
