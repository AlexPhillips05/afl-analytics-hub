from datetime import date

import numpy as np
import pandas as pd
import pytest

from brownlow_projection.season import (ESTIMATE_COLUMNS, PROJECTION_COLUMNS, SeasonData, Settings, as_of_round,
                                        latest_round, project)

SETTINGS = Settings(half_life=5.0, shrink=3.0, no_history=-1.0)
A, B = ["a1", "a2", "a3"], ["b1", "b2", "b3"]


def _apps(games):
    """games: (match_id, round, day, {team: players})."""
    return pd.DataFrame([(m, date(2027, 3, d), r, t, p) for m, r, d, squads in games
                         for t, ps in squads.items() for p in ps],
                        columns=["match_id", "date", "round_number", "team", "player_id"])


def _estimates(match_id, players, expected):
    p3 = np.array(expected) / 6.0
    return pd.DataFrame({"match_id": match_id, "player_id": players, "p3": p3, "p2": p3, "p1": p3,
                         "expected_votes": expected})


EXPECTED = [2.0, 1.5, 1.0, 0.8, 0.4, 0.3]   # sums to 6


def _season(apps, estimates, unplayed=()):
    empty_apps = apps.iloc[0:0]
    return SeasonData(2027, apps, estimates, list(unplayed), empty_apps, pd.DataFrame(columns=ESTIMATE_COLUMNS))


def test_projection_adds_played_and_projected_votes():
    apps = _apps([("m1", 1, 1, {"A": A, "B": B})])
    data = _season(apps, _estimates("m1", A + B, EXPECTED), unplayed=[("f2", "A", "B")])
    table = project(data, SETTINGS, set(), 2_000, seed=1)

    assert list(table.columns) == PROJECTION_COLUMNS
    assert table.set_index("player_id")["votes_so_far"]["a1"] == pytest.approx(2.0)
    assert table["expected_total"].sum() == pytest.approx(12.0)       # 6 per game, both games
    assert np.nansum(table["p_win"]) >= 1.0
    assert set(table["team"]) == {"A", "B"}


def test_a_played_game_without_estimates_uses_its_actual_line_up():
    apps = _apps([("m1", 1, 1, {"A": A, "B": B}), ("m2", 2, 8, {"A": ["a1"], "B": ["b1"]})])
    data = _season(apps, _estimates("m1", A + B, EXPECTED))
    table = project(data, SETTINGS, set(), 500, seed=2)
    assert table["expected_total"].sum() == pytest.approx(6.0 + 5.0)   # m2 had two players: 3 + 2


def test_ineligible_players_poll_but_cannot_win():
    apps = _apps([("m1", 1, 1, {"A": A, "B": B})])
    table = project(_season(apps, _estimates("m1", A + B, EXPECTED)), SETTINGS, {"a1"}, 500, seed=3)
    a1 = table.set_index("player_id").loc["a1"]
    assert bool(a1["ineligible"]) and np.isnan(a1["p_win"]) and a1["expected_total"] > 0


def test_estimated_games_must_give_out_six_votes():
    apps = _apps([("m1", 1, 1, {"A": A, "B": B})])
    with pytest.raises(ValueError, match="m1"):
        project(_season(apps, _estimates("m1", A + B, [3.0] * 6)), SETTINGS, set(), 10, seed=4)


def test_an_unplayed_game_needs_known_players_for_both_clubs():
    apps = _apps([("m1", 1, 1, {"A": A, "B": B})])
    data = _season(apps, _estimates("m1", A + B, EXPECTED), unplayed=[("f2", "A", "C")])
    with pytest.raises(ValueError, match="C"):
        project(data, SETTINGS, set(), 10, seed=5)


def test_as_of_round_turns_later_games_into_unplayed_games():
    apps = _apps([("m1", 1, 1, {"A": A, "B": B}), ("m2", 2, 8, {"A": A, "B": B})])
    est = pd.concat([_estimates("m1", A + B, EXPECTED), _estimates("m2", A + B, EXPECTED)], ignore_index=True)
    data = _season(apps, est)
    assert latest_round(data) == 2
    first = as_of_round(data, 1)
    assert set(first.appearances["match_id"]) == {"m1"} and set(first.estimates["match_id"]) == {"m1"}
    assert first.unplayed == [("m2", "A", "B")]
    assert latest_round(_season(apps, est.iloc[0:0])) is None


def test_a_traded_player_is_a_candidate_for_his_current_club_only():
    from brownlow_projection.season import _candidates
    apps = _apps([("m1", 1, 1, {"A": A, "B": B})])
    prev_apps = _apps([("p1", 1, 1, {"C": ["c1", "c2", "c3", "a1"], "B": ["x1"]})])
    data = SeasonData(2027, apps, _estimates("m1", A + B, EXPECTED), [("f2", "A", "C")], prev_apps,
                      pd.DataFrame(columns=ESTIMATE_COLUMNS))
    cands = _candidates(data, SETTINGS.half_life)
    assert (cands["player_id"] == "a1").sum() == 1
    assert cands.set_index("player_id").loc["a1", "team"] == "A"
    assert set(cands.loc[cands["team"] == "C", "player_id"]) == {"c1", "c2", "c3"}

    table = project(data, SETTINGS, set(), 2_000, seed=6)
    assert table["expected_total"].sum() == pytest.approx(12.0)
    assert table.set_index("player_id").loc["a1", "team"] == "A"


def test_last_seasons_form_carries_into_the_projection_through_the_prior():
    apps = _apps([("m1", 1, 1, {"A": A, "B": B})])
    prev_apps = _apps([("p1", 1, 1, {"A": A, "B": B})])
    prev_est = _estimates("p1", A + B, [0.3, 0.3, 0.3, 0.3, 0.3, 4.5])   # b3 dominated last season
    prev_est["p3"] = [0.05, 0.05, 0.05, 0.05, 0.05, 0.75]
    flat = _estimates("m1", A + B, [1.0] * 6)
    data = SeasonData(2027, apps, flat, [("f2", "A", "B")], prev_apps, prev_est)
    table = project(data, Settings(5.0, 6.0, -1.0), set(), 4_000, seed=7).set_index("player_id")
    assert table.loc["b3", "expected_total"] > table.loc["b2", "expected_total"]


def test_with_no_games_left_expected_total_equals_votes_so_far():
    # Played games are nudged too, but their scores are debiased (debias.py) so each player keeps his estimate.
    from brownlow.plackett_luce import vote_probabilities
    probs = vote_probabilities(np.array([3.0, 1.5, 0.5, 0.0, -0.5, -1.0]), np.array([0]))   # a consistent PL game
    est = pd.DataFrame({"match_id": "m1", "player_id": A + B, "p3": probs[:, 0],
                        "expected_votes": probs @ np.array([3.0, 2.0, 1.0])})
    apps = _apps([("m1", 1, 1, {"A": A, "B": B})])
    nudged = Settings(half_life=5.0, shrink=3.0, no_history=-1.0, sigma=1.5)
    table = project(_season(apps, est), nudged, set(), 20_000, seed=6)
    assert table["expected_total"].to_numpy() == pytest.approx(table["votes_so_far"].to_numpy(), abs=0.05)


def test_a_played_games_debiasing_is_solved_once_across_projections(monkeypatch):
    # Performance guard: replays project the same played games round after round; the solve is cached per game.
    from brownlow_projection import debias
    calls = []
    real = debias.debias_scores
    monkeypatch.setattr(debias, "_CACHE", {})
    monkeypatch.setattr(debias, "debias_scores", lambda *a, **k: calls.append(1) or real(*a, **k))
    apps = _apps([("m1", 1, 1, {"A": A, "B": B}), ("m2", 2, 8, {"A": A, "B": B})])
    est = pd.concat([_estimates("m1", A + B, EXPECTED), _estimates("m2", A + B, EXPECTED)], ignore_index=True)
    nudged = Settings(half_life=5.0, shrink=3.0, no_history=-1.0, sigma=1.0)
    project(_season(apps, est), nudged, set(), 100, seed=7)
    project(as_of_round(_season(apps, est), 1), nudged, set(), 100, seed=7)
    project(_season(apps, est), nudged, set(), 100, seed=8)
    assert len(calls) == 2
