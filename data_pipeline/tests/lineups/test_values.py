import pandas as pd
import pytest

from lineups.values import SUB, ValueSettings, replacement_level, value_after, value_track


def games(rows):
    return pd.DataFrame(rows, columns=["season", "player_id", "position", "rating_points"])


def test_first_game_is_the_replacement_level_then_shrunk_mean():
    g = games([(2013, "a", "C", 20.0), (2013, "a", "C", 10.0)])
    pre, current = value_track(g, ValueSettings(half_life=1e9, shrink=2.0), replacement=5.0)
    assert pre.tolist() == pytest.approx([5.0, (20 + 2 * 5) / (1 + 2)])
    assert current["a"] == pytest.approx((30 + 2 * 5) / (2 + 2))


def test_recency_weighting_halves_each_half_life():
    g = games([(2013, "a", "C", 10.0), (2013, "a", "C", 20.0), (2013, "a", "C", 0.0)])
    pre, _ = value_track(g, ValueSettings(half_life=1.0, shrink=0.0), replacement=0.0)
    # Before game 3: weighted sum 0.5*10 + 20 = 25, weight 1.5
    assert pre.iloc[2] == pytest.approx(25 / 1.5)


def test_a_game_never_sees_itself():
    a = games([(2013, "a", "C", 10.0), (2013, "a", "C", 99.0)])
    b = games([(2013, "a", "C", 10.0), (2013, "a", "C", -99.0)])
    s = ValueSettings(shrink=1.0)
    assert value_track(a, s, 0.0)[0].iloc[1] == value_track(b, s, 0.0)[0].iloc[1]


def test_sub_games_and_missing_metrics_do_not_update_values():
    g = games([(2023, "a", "C", 10.0), (2023, "a", SUB, 0.0), (2023, "a", "C", None), (2023, "a", "C", 10.0)])
    pre, _ = value_track(g, ValueSettings(half_life=1e9, shrink=1.0), replacement=0.0)
    assert pre.iloc[1] == pre.iloc[2] == pre.iloc[3] == pytest.approx(10 / 2)


def test_replacement_level_is_a_quantile_of_non_sub_games_in_range():
    g = games([(2013, "a", "C", 0.0), (2013, "b", "C", 10.0), (2013, "c", SUB, -50.0), (2022, "d", "C", 100.0)])
    assert replacement_level(g, "rating_points", 0.5, 2012, 2021) == pytest.approx(5.0)


def test_value_after_includes_the_game_just_played_and_is_pre_for_sub_rows():
    g = games([(2013, "a", "C", 20.0), (2013, "a", SUB, 0.0), (2013, "b", "C", None)])
    after = value_after(g, ValueSettings(half_life=1e9, shrink=2.0), replacement=5.0)
    assert after.iloc[0] == pytest.approx((20 + 10) / 3)
    assert after.iloc[1] == pytest.approx((20 + 10) / 3)      # sub game: the pre-game value
    assert after.iloc[2] == pytest.approx(5.0)                # metric missing: pre-game value (replacement)
