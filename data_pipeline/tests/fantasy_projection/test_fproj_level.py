import numpy as np
import pandas as pd
import pytest

from fantasy_projection.level import check, players_per_club, points_to_add, target_average


def _games(season, per_club, points, rounds=2, first=1, is_final=False):
    """Clubs A and B, `per_club` players each scoring `points`, once a round."""
    return pd.DataFrame([
        {"game_key": f"{season}-{r}", "season": season, "round_number": r, "team": t, "player_id": f"{t}{i}",
         "is_final": is_final, "played": True, "fantasy_points": points}
        for r in range(first, first + rounds) for t in "AB" for i in range(per_club)])


def test_pre_season_target_is_last_seasons_club_total_over_this_seasons_players():
    # 22 players at 69 = 1,518 a club; 23 players share it in 2021
    assert players_per_club(2020) == 22 and players_per_club(2021) == 23
    assert target_average(_games(2019, 22, 69.0), 2020) == pytest.approx(69.0 * 0.8)    # 2020: 16-minute quarters
    assert target_average(_games(2020, 22, 69.0 * 0.8), 2021) == pytest.approx(66.0)


def test_finals_dont_count_and_no_last_season_means_no_target():
    games = pd.concat([_games(2025, 23, 66.0), _games(2025, 23, 90.0, first=25, is_final=True)])
    assert target_average(games, 2026) == pytest.approx(66.0)
    assert target_average(games, 2030) is None


def test_this_seasons_average_takes_over_with_last_season_worth_five_rounds():
    games = pd.concat([_games(2025, 23, 66.0), _games(2026, 23, 72.0, rounds=5)])
    assert target_average(games, 2026) == pytest.approx(69.0)


def test_points_to_add_weights_by_chance_and_ignores_missing_games():
    expected = np.array([[60.0, np.nan], [90.0, 90.0]])
    chance = np.array([[1.0, 0.0], [0.5, 0.5]])
    assert points_to_add(expected, chance, 80.0) == pytest.approx(5.0)     # average (60 + 90) / 2 = 75
    assert points_to_add(expected, np.zeros((2, 2)), 80.0) == 0.0


def test_check_warns_over_two_points_and_stops_over_five():
    assert [check(a, 66.0) for a in (65.0, 63.5, 68.5, 60.0, 72.0)] == ["ok", "warn", "warn", "stop", "stop"]
