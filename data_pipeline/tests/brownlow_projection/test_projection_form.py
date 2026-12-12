from datetime import date

import numpy as np
import pandas as pd
import pytest

from brownlow_projection.form import (centred_scores, form_scores, play_chances, recency_weights, season_form)


def _apps(rows):
    """rows: (match_id, day, team, player_id)."""
    return pd.DataFrame([(m, date(2027, 3, d), 1, t, p) for m, d, t, p in rows],
                        columns=["match_id", "date", "round_number", "team", "player_id"])


def test_recency_weights_halve_every_half_life_games():
    assert recency_weights(3, 1.0) == pytest.approx([0.25, 0.5, 1.0])
    assert recency_weights(3, 2.0) == pytest.approx([0.5, 2 ** -0.5, 1.0])


def test_scores_are_centred_within_each_game():
    est = pd.DataFrame({"match_id": ["m", "m"], "player_id": ["a", "b"], "p3": [np.exp(-1), np.exp(-3)],
                        "expected_votes": [3.0, 3.0]})
    assert centred_scores(est)["score"].tolist() == pytest.approx([1.0, -1.0])


def test_season_form_weights_recent_games_more():
    apps = _apps([("m1", 1, "A", "a"), ("m1", 1, "B", "b"), ("m2", 8, "A", "a"), ("m2", 8, "B", "b")])
    # Centred scores for a: +1 in m1, +3 in m2 (b gets the opposite).
    est = pd.DataFrame({"match_id": ["m1", "m1", "m2", "m2"], "player_id": ["a", "b", "a", "b"],
                        "p3": np.exp([1.0, -1.0, 3.0, -3.0]), "expected_votes": [3.0] * 4})
    form = season_form(apps, est, half_life=1.0)
    assert form.loc["a", "avg"] == pytest.approx((0.5 * 1 + 1.0 * 3) / 1.5)
    assert form.loc["a", "weight"] == pytest.approx(1.5)


def test_season_form_of_no_games_is_empty():
    form = season_form(_apps([]), pd.DataFrame(columns=["match_id", "player_id", "p3", "expected_votes"]), 5.0)
    assert form.empty and list(form.columns) == ["avg", "weight"]


def test_form_shrinks_to_the_prior_or_the_no_history_default():
    current = pd.DataFrame({"avg": [2.0], "weight": [3.0]}, index=pd.Index(["a"], name="player_id"))
    prior = pd.Series({"a": -1.0, "b": 0.5})
    form = form_scores(["a", "b", "c"], current, prior, shrink=1.0, no_history=-2.0)
    assert form["a"] == pytest.approx((3.0 * 2.0 + 1.0 * -1.0) / 4.0)
    assert form["b"] == pytest.approx(0.5)      # no games this season: its prior
    assert form["c"] == pytest.approx(-2.0)     # no history at all


def test_chance_of_playing_is_a_weighted_share_and_zero_after_three_missed():
    games = [("m1", 1), ("m2", 8), ("m3", 15), ("m4", 22)]
    rows = [(m, d, "A", "regular") for m, d in games]
    rows += [(m, d, "A", "dropped") for m, d in games[:1]]           # missed the last 3
    rows += [(m, d, "A", "returning") for m, d in games[:2] + games[3:]]  # missed m3 only
    chances = play_chances(_apps(rows), half_life=1.0).set_index("player_id")["chance"]
    w = np.array([0.125, 0.25, 0.5, 1.0])
    assert chances["regular"] == pytest.approx(1.0)
    assert chances["dropped"] == 0.0
    assert chances["returning"] == pytest.approx((w[0] + w[1] + w[3]) / w.sum())
