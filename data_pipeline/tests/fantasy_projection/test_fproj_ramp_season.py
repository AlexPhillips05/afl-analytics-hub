# data_pipeline/tests/fantasy_projection/test_fproj_ramp_season.py
import numpy as np
import pandas as pd

from fantasy.ramp import RampState, RampTable
from fantasy_projection.ramp_season import expected_multipliers, ramp_states, slot_after_bye

T = RampTable({"first": 0.9, "short": 0.8, "long_1": 0.5, "long_2": 0.6, "long_3": 0.7, "long_4_5": 0.75})


def test_certain_games_follow_the_buckets():
    started = RampState(True, 0, 0)
    out = expected_multipliers([started, RampState(), RampState(True, 3, 0)],
                               np.array([[False, True, False]] * 3), np.ones((3, 3)), T)
    np.testing.assert_allclose(out[0], [1.0, 0.8, 1.0])          # the bye before game 2: a short break
    np.testing.assert_allclose(out[1], [0.9, 0.8, 1.0])          # first game of the season, then the bye
    np.testing.assert_allclose(out[2], [0.5, 0.6, 0.7])          # back from a long absence: the ramp


def test_certain_misses_build_a_long_absence():
    out = expected_multipliers([RampState(True, 0, 0)], np.zeros((1, 4), bool),
                               np.array([[0.0, 0.0, 0.0, 1.0]]), T)
    assert out[0, 3] == 0.5                                       # missed three: long_1 if he plays the fourth


def test_uncertain_game_averages_the_states():
    out = expected_multipliers([RampState(True, 0, 0)], np.zeros((1, 2), bool), np.array([[0.4, 1.0]]), T)
    # game 2: played game 1 (0.4) -> no ramp (1.0); missed it (0.6) -> short break (0.8)
    assert abs(out[0, 1] - (0.4 * 1.0 + 0.6 * 0.8)) < 1e-12


def test_no_ramp_table_is_all_ones():
    out = expected_multipliers([RampState()], np.ones((1, 2), bool), np.ones((1, 2)), RampTable({}, adopted=False))
    assert out.tolist() == [[1.0, 1.0]]


def _history():
    d = [pd.Timestamp("2025-03-01") + pd.Timedelta(days=7 * i) for i in range(5)]
    rows = [("q", "A", 2025, f"g{i}", d[i], False, True) for i in range(5)]
    rows += [("p", "A", 2025, "g0", d[0], False, True), ("p", "A", 2025, "g1", d[1], False, True)]
    return pd.DataFrame(rows, columns=["player_id", "team", "season", "game_key", "date", "is_final", "played"])


def test_states_after_the_games_so_far():
    s = ramp_states(_history(), 2025, {"p": "A", "q": "A", "new": "A", "traded": "B"})
    assert s["p"] == RampState(True, 3, 0)                       # missed g2-g4
    assert s["q"] == RampState(True, 0, 0)
    assert s["new"] == RampState() and s["traded"] == RampState()


def test_slot_after_bye_uses_the_clubs_last_game():
    rows = pd.DataFrame({"team": ["A", "A", "B"],
                         "date": pd.to_datetime(["2025-04-05", "2025-04-19", "2025-04-05"])})
    # A's last game: 2025-03-29 (g4): 7 days, then 14 days; B has no game this season yet
    assert slot_after_bye(rows, _history(), 2025).tolist() == [False, True, False]
