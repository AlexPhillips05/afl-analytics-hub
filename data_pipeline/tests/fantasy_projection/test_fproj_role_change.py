"""When a player's role changed since his last game: another named line, or more or less of the ruck work."""
import pandas as pd

from fantasy_projection.role_change import SKIP, line_changes, reasons, ruck_changes


def _features(positions, supply=None, share=0.6, known=1.0, played=True):
    n = len(positions)
    return pd.DataFrame({"player_id": "a", "game_key": [str(i) for i in range(n)], "position": positions,
                         "date": pd.date_range("2026-03-20", periods=n, freq="7D"), "played": played,
                         "hitout_share": share, "weights_known": known, "ho_supply": supply or [1.0] * n})


def test_the_line_is_compared_with_the_last_one_he_was_named_in():
    assert line_changes(_features(["FB", "INT", "C", "C"])).tolist() == ["none", "bench", "role", "none"]


def test_a_ruckman_whose_partner_goes_out_or_comes_back_has_changed():
    f = _features(["RK"] * 5, [1.0, 0.75, 0.8, 1.05, 0.81])
    assert ruck_changes(f).tolist() == [False, True, False, True, False]


def test_only_ruckmen_whose_team_is_known_count():
    supply = [1.0, 0.5]
    assert not ruck_changes(_features(["RK"] * 2, supply, share=0.24)).any()
    assert not ruck_changes(_features(["RK"] * 2, supply, known=0.0)).any()


def test_line_comes_before_ruck_and_ruck_before_bench():
    f = _features(["RK", "INT", "FF", "FF"], [1.0, 0.5, 1.0, 1.0])
    assert reasons(f).tolist() == ["none", "ruck", "role", "none"] and set(SKIP) == {"role", "ruck"}


def test_an_unplayed_game_is_never_the_last_one():
    f = _features(["RK", "FF", "RK"], [1.0, 0.5, 1.0], played=[True, False, False])
    assert reasons(f).tolist() == ["none", "role", "none"]


def test_the_order_of_the_rows_does_not_matter():
    f = _features(["RK", "RK", "FF"], [1.0, 0.5, 0.5])
    assert reasons(f.iloc[::-1]).sort_index().tolist() == ["none", "ruck", "role"]
