from datetime import date

import numpy as np
import pandas as pd
import pytest

from brownlow_projection.replay import (actual_results, club_run_home, estimated_rounds, log_loss, naive_projection,
                                        no_history_form, stage_of, top3_outcomes, total_errors, winner_log_loss)
from brownlow_projection.season import ESTIMATE_COLUMNS, SeasonData

APPS = pd.DataFrame(
    [(m, date(2027, 3, d), r, t, p) for m, r, d in (("m1", 1, 1), ("m2", 2, 8))
     for t, ps in (("A", ["a1", "a2"]), ("B", ["b1", "b2"])) for p in ps],
    columns=["match_id", "date", "round_number", "team", "player_id"])
EST = pd.DataFrame({"match_id": ["m1"] * 4 + ["m2"] * 4, "player_id": ["a1", "a2", "b1", "b2"] * 2,
                    "p3": [0.5, 0.2, 0.2, 0.1] * 2,
                    "p2": [0.3, 0.2, 0.2, 0.1] * 2, "p1": [0.2, 0.2, 0.1, 0.1] * 2,
                    "expected_votes": [3.0, 1.0, 1.5, 0.5, 2.0, 2.0, 1.0, 1.0]})


def _data(unplayed=()):
    return SeasonData(2027, APPS, EST, list(unplayed), APPS.iloc[0:0], pd.DataFrame(columns=ESTIMATE_COLUMNS))


def test_estimated_rounds_and_stages():
    assert estimated_rounds(_data()) == [1, 2]
    assert [stage_of(r) for r in (0, 8, 9, 16, 17, 24)] == ["rounds 0-8"] * 2 + ["rounds 9-16"] * 2 + ["rounds 17+"] * 2


def test_naive_projection_extrapolates_the_rate_per_game():
    table = naive_projection(_data(unplayed=[("f3", "A", "B"), ("f4", "A", "C")]), set(), 4_000, seed=0)
    a1 = table.set_index("player_id").loc["a1"]
    assert a1["votes_so_far"] == pytest.approx(5.0)
    assert a1["expected_total"] == pytest.approx(5.0 + 2.5 * 2, abs=0.1)     # 2.5 a game, 2 games left
    b1 = table.set_index("player_id").loc["b1"]
    assert b1["expected_total"] == pytest.approx(2.5 + 1.25, abs=0.1)        # 1 game left


def test_naive_projection_keeps_uncertainty_once_every_game_is_played():
    # Nothing left to play, but each played game's votes are still uncertain, so a close rival keeps a chance.
    est = EST.copy()
    est["expected_votes"] = 3 * est["p3"] + 2 * est["p2"] + est["p1"]
    est.loc[est["player_id"] == "b1", ["p3", "p2", "p1"]] = [0.5, 0.3, 0.2]
    est.loc[est["player_id"] == "a1", ["p3", "p2", "p1"]] = [0.5, 0.3, 0.2]
    est["expected_votes"] = 3 * est["p3"] + 2 * est["p2"] + est["p1"]
    est.loc[est["player_id"] == "a1", "expected_votes"] += 0.1
    data = SeasonData(2027, APPS, est, [], APPS.iloc[0:0], pd.DataFrame(columns=ESTIMATE_COLUMNS))
    table = naive_projection(data, set(), 4_000, seed=1).set_index("player_id")
    a1_votes = est[est["player_id"] == "a1"]["expected_votes"].sum()
    assert table.loc["a1", "expected_total"] == pytest.approx(a1_votes, abs=0.1)
    assert 0.0 < table.loc["a1", "p_win"] < 1.0
    assert table.loc["b1", "p_win"] > 0.0


def test_actual_results_skip_ineligible_winners_and_share_third():
    votes = pd.Series({"x": 30, "y": 28, "z": 20, "w": 20, "v": 5})
    assert actual_results(votes, set()) == ({"x"}, {"x", "y", "z", "w"})
    assert actual_results(votes, {"x"})[0] == {"y"}


def test_winner_log_loss_caps_shared_wins_at_one():
    table = pd.DataFrame({"player_id": ["x", "y"], "p_win": [0.7, 0.6], "p_top3": [0.9, 0.5]})
    assert winner_log_loss(table, {"x", "y"}) == pytest.approx(0.0)


def test_replay_season_blocks_players_only_from_their_round():
    data = _data()
    from brownlow_projection.replay import replay_season
    from brownlow_projection.season import Settings
    tables = replay_season(data, Settings(5.0, 3.0, -0.5), {"a1": 2}, 200)
    flag = {r: t.set_index("player_id")["ineligible"]["a1"] for r, t in tables.items()}
    assert flag == {1: False, 2: True}


def test_stage_table_order_and_gate_flag():
    from brownlow_projection.replay import by_stage
    errors = pd.DataFrame({"stage": ["rounds 17+", "rounds 0-8", "rounds 9-16"], "error": [1.0, 2.0, 3.0],
                           "inside": [True, False, True]})
    assert by_stage(errors).index.tolist() == ["rounds 0-8", "rounds 9-16", "rounds 17+"]


def test_log_losses():
    table = pd.DataFrame({"player_id": ["x", "y"], "p_win": [0.6, 0.3], "p_top3": [0.9, 0.5]})
    assert winner_log_loss(table, {"x"}) == pytest.approx(-np.log(0.6))
    assert winner_log_loss(table, {"q"}) == pytest.approx(-np.log(1e-4))
    p, y = top3_outcomes(table, {"x", "q"})
    assert p.tolist() == [0.9, 0.5, 0.0] and y.tolist() == [True, False, True]
    assert log_loss(np.array([0.9, 0.5]), np.array([True, False])) == pytest.approx(
        -(np.log(0.9) + np.log(0.5)) / 2)


def test_total_errors_take_the_top_n_and_check_the_range():
    table = pd.DataFrame({"player_id": ["x", "y", "z"], "team": ["A", "A", "B"],
                          "expected_total": [20.0, 15.0, 1.0], "low": [15.0, 12.0, 0.0], "high": [25.0, 18.0, 3.0]})
    errors = total_errors(table, pd.Series({"x": 26, "y": 14}), top_n=2)
    assert errors["player_id"].tolist() == ["x", "y"]
    assert errors["error"].tolist() == [6.0, -1.0]
    assert errors["inside"].tolist() == [False, True]


def test_club_run_home_averages_win_chances_over_remaining_games():
    probs = {"m3": {"A": 0.8, "B": 0.2}, "m4": {"A": 0.4, "C": 0.6}}
    run_home = club_run_home([("m3", "A", "B"), ("m4", "A", "C")], probs)
    assert run_home.to_dict() == pytest.approx({"A": 0.6, "B": 0.2, "C": 0.6})


def test_no_history_form_is_the_median_of_new_players():
    # No previous season, so every player counts as new.
    value = no_history_form([_data()], half_life=5.0)
    # Each player's centred score is the same in both games; the median of the four is log 0.2 minus the mean.
    assert value == pytest.approx(np.log(0.2) - np.mean(np.log([0.5, 0.2, 0.2, 0.1])))


def test_fit_sigma_returns_a_grid_point_and_both_losses(monkeypatch):
    from brownlow_projection import replay
    from brownlow_projection.season import Settings
    monkeypatch.setattr(replay, "GRID_SIGMA", (0.0, 1.0))
    votes = {2027: pd.Series({"a1": 5, "a2": 3, "b1": 2, "b2": 1})}
    best, grid = replay.fit_sigma([_data()], votes, Settings(5.0, 3.0, -0.5), sims=50)
    assert best.sigma in (0.0, 1.0)
    assert (best.half_life, best.shrink, best.no_history) == (5.0, 3.0, -0.5)
    assert grid.columns.tolist() == ["sigma", "top3_log_loss", "winner_log_loss"]
    assert grid["sigma"].tolist() == [0.0, 1.0]
